import { readScopedDailyAnalytics, readScopedHourlyAnalytics, scopedServerCountSql, splitAnalyticsScopeQuery } from "../lib/analytics-source-scope.js";
import { projectEligibleForHourlyAnalytics, readCompletedHourlyReport } from "../lib/hourly-analytics.js";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { OrgRole } from "@prisma/client";
import { prisma } from "../lib/db.js";
import { canManageMembers } from "../lib/org-permissions.js";
import { requireProjectAccess } from "./web-analytics.js";
import {
  createWebAnalyticsLimiter, shiftUtcDays, utcDayString,
  SERVER_REQUEST_COUNTS_BATCH_PATH, WEB_ANALYTICS_RETENTION_DAYS, webAnalyticsReportRange,
} from "../lib/web-analytics-config.js";
import {
  issueServerRequestCredential, parseServerRequestBatch, parseServerRequestRoutes, readServerRequestCredential, serverRequestDigestMatches,
  projectEligibleForServerRequests, serverRequestInstallBatchLimit, serverRequestInstallProjectScope,
  serverRequestIntakeEnabled, serverRequestSettingsInput,
} from "../lib/server-request-counts.js";

const MANAGED_PATH = "/v1/projects/:projectId/server-request-counts";

export async function serverRequestIntakeRoutes(app: FastifyInstance) {
  const installLimit = serverRequestInstallBatchLimit();
  const scope = serverRequestInstallProjectScope();
  const limiter = createWebAnalyticsLimiter({ globalMax: installLimit ?? 1, projectMax: 12 });
  app.setErrorHandler((error, _request, reply) => {
    const status = typeof error === "object" && error !== null && "statusCode" in error &&
      typeof error.statusCode === "number" ? error.statusCode : undefined;
    if (status === 413 || status === 415) return reply.code(status).send({ error: "Invalid document count batch" });
    if (status && status < 500) return reply.code(400).send({ error: "Invalid document count batch" });
    return reply.code(503).send({ error: "Document count intake unavailable" });
  });

  app.post(SERVER_REQUEST_COUNTS_BATCH_PATH, {
    bodyLimit: 8192, logLevel: "silent",
    onRequest: async (req, reply) => {
      reply.header("Cache-Control", "no-store");
      if (installLimit === null || scope === null || !serverRequestIntakeEnabled()) return reply.code(404).send({ error: "Not available" });
      if (!limiter.allowGlobal(Date.now())) return reply.header("Retry-After", "60").code(429).send({ error: "Document count intake limit" });
      if (req.url !== SERVER_REQUEST_COUNTS_BATCH_PATH || req.headers.origin !== undefined ||
          req.headers.cookie !== undefined || req.headers.referer !== undefined) {
        return reply.code(400).send({ error: "Invalid document count batch" });
      }
      const credential = readServerRequestCredential(req.headers.authorization);
      if (!credential || !projectEligibleForServerRequests(scope, credential.projectId)) {
        return reply.code(401).send({ error: "Document count credential required" });
      }
      if (req.headers["content-type"]?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
        return reply.code(415).send({ error: "Invalid document count batch" });
      }
    },
  }, async (request, reply) => {
    const credential = readServerRequestCredential(request.headers.authorization)!;
    const now = new Date();
    const batch = parseServerRequestBatch(request.body, now);
    if (!batch) return reply.code(400).send({ error: "Invalid document count batch" });
    const status = await prisma.$transaction(async tx => {
      // Serialize admission per project and guard against concurrent rotation or disables.
      const [settings] = await tx.$queryRaw<{ enabled: boolean; routes: unknown; token_digest: string | null }[]>`
        SELECT s.enabled, s.routes, s.token_digest
        FROM "ServerRequestSettings" s
        JOIN "Project" p ON p.id = s.project_id
        JOIN "Organization" o ON o.id = p.organization_id
        WHERE s.project_id = ${credential.projectId} AND p.deleted_at IS NULL AND o.deleted_at IS NULL
        FOR UPDATE OF s FOR SHARE OF p, o
      `;
      if (!settings || !serverRequestDigestMatches(credential.digest, settings.token_digest)) return 401;
      if (!settings.enabled) return 403;
      if (!limiter.allowProject(credential.projectId, Date.now())) return 429;
      const prior = await tx.serverRequestBatchReceipt.findUnique({
        where: { project_id_flush_id: { project_id: credential.projectId, flush_id: batch.batchId } },
        select: { batch_digest: true },
      });
      if (prior) return prior.batch_digest === batch.digest ? 204 : 409;
      const labels = new Set(parseServerRequestRoutes(settings.routes).map(entry => entry.id));
      if (batch.counts.some(r => !labels.has(r.routeId))) return 403;
      await tx.serverRequestBatchReceipt.create({
        data: { project_id: credential.projectId, flush_id: batch.batchId, day: batch.date, batch_digest: batch.digest },
      });
      await tx.$executeRaw`
        INSERT INTO "ServerRequestDaily" (project_id, day, route_id, document_requests)
        SELECT ${credential.projectId}, CAST(${batch.day} AS DATE), r."routeId", r.count
        FROM jsonb_to_recordset(CAST(${JSON.stringify(batch.counts)} AS JSONB)) AS r("routeId" VARCHAR(64), count BIGINT)
        ON CONFLICT (project_id, day, route_id) DO UPDATE
        SET document_requests = "ServerRequestDaily".document_requests + excluded.document_requests
      `;
      const hourly = projectEligibleForHourlyAnalytics(credential.projectId);
      if (batch.hourDate && hourly) {
        await tx.$executeRaw`
          INSERT INTO "ServerRequestHourly" (project_id, hour, route_id, document_requests)
          SELECT ${credential.projectId}, CAST(${batch.hourDate} AS TIMESTAMPTZ), r."routeId", r.count
          FROM jsonb_to_recordset(CAST(${JSON.stringify(batch.counts)} AS JSONB)) AS r("routeId" VARCHAR(64), count BIGINT)
          ON CONFLICT (project_id, hour, route_id) DO UPDATE
          SET document_requests = "ServerRequestHourly".document_requests + excluded.document_requests
        `;
        // The first possible full hour follows the earliest stored observation, not receipt time.
        // The per-project hourly PK provides an indexed first row. Later retention cannot move
        // coverage forward; a late earlier batch or an old arrival-time baseline can move it back.
        await tx.$executeRaw`
          INSERT INTO "HourlyAnalyticsCoverage" (project_id, source, first_full_hour)
          SELECT project_id, 'server', hour + INTERVAL '1 hour'
          FROM "ServerRequestHourly" WHERE project_id = ${credential.projectId}
          ORDER BY hour ASC LIMIT 1
          ON CONFLICT (project_id, source) DO UPDATE SET first_full_hour = excluded.first_full_hour
          WHERE excluded.first_full_hour < "HourlyAnalyticsCoverage".first_full_hour
        `;
      }
      await tx.$executeRaw(scopedServerCountSql(credential.projectId, batch.date, batch.hourDate, batch.counts, hourly));
      return 204;
    });
    if (status === 204) return reply.code(204).send();
    const messages: Record<number, string> = {
      401: "Document count credential required",
      403: "Document count collection not allowed",
      409: "Batch ID already used for different counts",
      429: "Document count intake limit",
    };
    if (status === 429) reply.header("Retry-After", "60");
    return reply.code(status).send({ error: messages[status] });
  });
}

function settingsView(settings: { enabled: boolean; routes: unknown; token_digest: string | null } | null, role: OrgRole, available: boolean) {
  return {
    enabled: settings?.enabled ?? false, routes: parseServerRequestRoutes(settings?.routes),
    tokenConfigured: !!settings?.token_digest, canManageSettings: canManageMembers(role), available,
  };
}

async function requireOwner(
  request: FastifyRequest<{ Params: { projectId: string } }>, reply: FastifyReply,
) {
  const project = await requireProjectAccess(request, reply);
  if (!project) return null;
  if (!canManageMembers(project.role)) { reply.code(403).send({ error: "Only an organization owner can manage settings" }); return null; }
  return project;
}

export async function serverRequestManagementRoutes(app: FastifyInstance) {
  app.get<{ Params: { projectId: string } }>(`${MANAGED_PATH}/hourly`, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireProjectAccess(request, reply);
    if (!access) return;
    const query = splitAnalyticsScopeQuery(request.query);
    if (!query || (query.scope && Object.keys(query.unscoped).length)) return reply.code(400).send({ error: "Invalid hourly App or Env scope" });
    if (query.scope) return reply.send(await readScopedHourlyAnalytics(
      access.projectId, "server", query.scope, projectEligibleForHourlyAnalytics(access.projectId),
    ));
    return reply.send(await readCompletedHourlyReport(access.projectId, "server"));
  });

  const installLimit = serverRequestInstallBatchLimit();
  const scope = serverRequestInstallProjectScope();
  const available = (projectId: string) => installLimit !== null && serverRequestIntakeEnabled() &&
    projectEligibleForServerRequests(scope, projectId);
  app.get<{ Params: { projectId: string } }>(`${MANAGED_PATH}/settings`, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireProjectAccess(request, reply);
    if (!access) return;
    return reply.send(settingsView(await prisma.serverRequestSettings.findUnique({ where: { project_id: access.projectId } }), access.role, available(access.projectId)));
  });
  // 160 rows with the longest valid UTF-8 labels/categories fit within this settings-only cap.
  app.put<{ Params: { projectId: string } }>(`${MANAGED_PATH}/settings`, { bodyLimit: 64 * 1024 }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireOwner(request, reply);
    if (!access) return;
    const result = serverRequestSettingsInput.safeParse(request.body);
    if (!result.success) return reply.code(400).send({ error: "Invalid server document count settings" });
    if (result.data.enabled && !available(access.projectId)) return reply.code(409).send({ error: "Server document count collection is not enabled on this installation" });
    return reply.send(settingsView(await prisma.serverRequestSettings.upsert({
      where: { project_id: access.projectId },
      create: { project_id: access.projectId, ...result.data }, update: result.data,
    }), access.role, available(access.projectId)));
  });
  app.post<{ Params: { projectId: string } }>(`${MANAGED_PATH}/credential`, { bodyLimit: 256 }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireOwner(request, reply);
    if (!access) return;
    if (!available(access.projectId)) return reply.code(409).send({ error: "Server document count collection is not enabled on this installation" });
    const { token, digest } = issueServerRequestCredential(access.projectId);
    await prisma.serverRequestSettings.upsert({
      where: { project_id: access.projectId },
      create: { project_id: access.projectId, token_digest: digest },
      update: { token_digest: digest },
    });
    return reply.send({ token });
  });
  app.delete<{ Params: { projectId: string } }>(`${MANAGED_PATH}/credential`, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireOwner(request, reply);
    if (!access) return;
    await prisma.serverRequestSettings.updateMany({ where: { project_id: access.projectId }, data: { token_digest: null } });
    return reply.code(204).send();
  });
  app.get<{ Params: { projectId: string } }>(`${MANAGED_PATH}/report`, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireProjectAccess(request, reply);
    if (!access) return;
    const query = splitAnalyticsScopeQuery(request.query);
    if (!query) return reply.code(400).send({ error: "Invalid App or Env scope" });
    const range = webAnalyticsReportRange(query.unscoped, new Date());
    if (!range) return reply.code(400).send({ error: "Invalid UTC document count report range" });
    if (query.scope) return reply.send(await readScopedDailyAnalytics(access.projectId, "server", query.scope, range));
    const where = { project_id: access.projectId, day: { gte: range.from, lte: range.to } };
    const [dayRows, routeRows, settings] = await prisma.$transaction([
      prisma.serverRequestDaily.groupBy({ by: ["day"], where, orderBy: { day: "asc" }, _sum: { document_requests: true } }),
      prisma.serverRequestDaily.groupBy({ by: ["route_id"], where, orderBy: { route_id: "asc" }, _sum: { document_requests: true } }),
      prisma.serverRequestSettings.findUnique({ where: { project_id: access.projectId }, select: { routes: true } }),
    ], { isolationLevel: "RepeatableRead" });
    const days = new Map(dayRows.map(row => [utcDayString(row.day), Number(row._sum?.document_requests ?? 0n)]));
    const daily = [];
    for (let d = range.from; d <= range.to; d = shiftUtcDays(d, 1)) {
      const day = utcDayString(d);
      daily.push({ day, documentRequests: days.get(day) ?? 0 });
    }
    const labels = new Map(parseServerRequestRoutes(settings?.routes).map(r => [r.id, { ...r, documentRequests: 0 }]));
    for (const row of routeRows) {
      const id = row.route_id;
      const route = labels.get(id) ?? { id, label: id, category: "Other", documentRequests: 0 };
      labels.set(id, { ...route, documentRequests: Number(row._sum?.document_requests ?? 0n) });
    }
    const routes = [...labels.values()].sort((a,b) => b.documentRequests - a.documentRequests || a.id.localeCompare(b.id));
    return reply.send({
      from: utcDayString(range.from), to: utcDayString(range.to), retentionDays: WEB_ANALYTICS_RETENTION_DAYS,
      totals: { documentRequests: daily.reduce((sum,row) => sum + row.documentRequests, 0) }, daily, routes,
    });
  });
}
