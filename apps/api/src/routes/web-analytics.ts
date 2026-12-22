import { readScopedDailyAnalytics, readScopedHourlyAnalytics, splitAnalyticsScopeQuery } from "../lib/analytics-source-scope.js";
import { Prisma } from "@prisma/client";
import { projectEligibleForHourlyAnalytics, readCompletedHourlyReport, shiftUtcHours, utcHour } from "../lib/hourly-analytics.js";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { OrgRole } from "@prisma/client";
import { requireSessionUser } from "../lib/auth-session.js";
import { prisma } from "../lib/db.js";
import { readOrganizationIdHeader } from "../lib/http-headers.js";
import { canManageMembers, getMembershipRoleForProject } from "../lib/org-permissions.js";
import {
  createWebAnalyticsLimiter, isExactWebAnalyticsOrigin, parseWebAnalyticsRoutes,
  shiftUtcDays, utcDay, utcDayString, WEB_ANALYTICS_COLLECT_PATH,
  WEB_ANALYTICS_RETENTION_DAYS, webAnalyticsCollectInput, webAnalyticsReportRange,
  webAnalyticsSettingsInput,
} from "../lib/web-analytics-config.js";

const MANAGED_PATH = "/v1/projects/:projectId/web-analytics";
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const COLLECT_BODY_LIMIT = 256;

/** Accepted fetches are intentionally anonymous. Origin is a browser boundary, not a credential. */
export async function webAnalyticsCollectorRoutes(app: FastifyInstance) {
  const limiter = createWebAnalyticsLimiter();
  app.setErrorHandler((error, _request, reply) => {
    const status = error && typeof error === "object" && "statusCode" in error && typeof error.statusCode === "number" ? error.statusCode : 500;
    const code = status === 413 ? 413 : status === 415 ? 415 : status < 500 ? 400 : 503;
    return reply.code(code).send({ error: code === 503 ? "Collector unavailable" : "Invalid collector request" });
  });

  // A preflight has no project id to authorize. The real browser request is a
  // credential-free simple CORS POST using text/plain;charset=UTF-8.
  app.options(WEB_ANALYTICS_COLLECT_PATH, { logLevel: "silent" }, async (_request, reply) =>
    reply.header("Cache-Control", "no-store").code(204).send());

  app.post(WEB_ANALYTICS_COLLECT_PATH, {
    bodyLimit: COLLECT_BODY_LIMIT,
    logLevel: "silent",
    onRequest: async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      if (!limiter.allowGlobal(Date.now())) return reply.code(429).send({ error: "Collector rate limit" });
      if (request.url.includes("?") || request.headers.cookie !== undefined || request.headers.authorization !== undefined) {
        return reply.code(400).send({ error: "Invalid collector request" });
      }
      if (typeof request.headers.origin !== "string" || !isExactWebAnalyticsOrigin(request.headers.origin)) {
        return reply.code(403).send({ error: "Collection not allowed" });
      }
    },
  }, async (request, reply) => {
    const origin = request.headers.origin!;
    let body: unknown = request.body;
    if (typeof body === "string") {
      try { body = JSON.parse(body); }
      catch { return reply.code(400).send({ error: "Invalid collector request" }); }
    }
    const input = webAnalyticsCollectInput.safeParse(body);
    if (!input.success) return reply.code(400).send({ error: "Invalid collector request" });
    const projectId = input.data.projectId.toLowerCase();
    const { routeId } = input.data;
    const cfg = await prisma.webAnalyticsSettings.findFirst({
      where: {
        project_id: projectId, enabled: true, allowed_origins: { has: origin },
        project: { deleted_at: null, organization: { deleted_at: null } },
      },
      select: { routes: true },
    });
    if (!cfg || !parseWebAnalyticsRoutes(cfg.routes).some((entry) => entry.id === routeId)) {
      return reply.code(403).send({ error: "Collection not allowed" });
    }
    reply.header("Access-Control-Allow-Origin", origin).header("Vary", "Origin");
    if (!limiter.allowProject(projectId, Date.now())) return reply.code(429).send({ error: "Collector rate limit" });

    const now = new Date();
    const day = utcDayString(utcDay(now));
    const hour = utcHour(now);
    const hourly = projectEligibleForHourlyAnalytics(projectId);
    // Re-check the current settings inside the write so a disabled route cannot be counted
    // after a concurrent owner settings change commits. Keep only the three dimensions/count.
    const affected = await prisma.$queryRaw<{ project_id: string }[]>`
      WITH allowed AS (
        SELECT s.project_id FROM "WebAnalyticsSettings" s
        INNER JOIN "Project" p ON p.id = s.project_id
        INNER JOIN "Organization" o ON o.id = p.organization_id
        WHERE s.project_id = ${projectId} AND s.enabled
          AND ${origin} = ANY(s.allowed_origins)
          AND s.routes @> jsonb_build_array(jsonb_build_object('id', CAST(${routeId} AS TEXT)))
          AND p.deleted_at IS NULL AND o.deleted_at IS NULL
        FOR SHARE OF s, p, o
      ), daily AS (
        INSERT INTO "WebAnalyticsDaily" (project_id, day, route_id, pageviews)
        SELECT project_id, CAST(${day} AS DATE), ${routeId}, 1 FROM allowed
        ON CONFLICT (project_id, day, route_id) DO UPDATE
          SET pageviews = "WebAnalyticsDaily".pageviews + 1
        RETURNING project_id
      )
      ${hourly ? Prisma.sql`, counted_hour AS (
        INSERT INTO "WebAnalyticsHourly" (project_id, hour, route_id, pageviews)
        SELECT project_id, CAST(${hour} AS TIMESTAMPTZ), ${routeId}, 1 FROM daily
        ON CONFLICT (project_id, hour, route_id) DO UPDATE
          SET pageviews = "WebAnalyticsHourly".pageviews + 1
        RETURNING project_id
      ), coverage AS (
        INSERT INTO "HourlyAnalyticsCoverage" (project_id, source, first_full_hour)
        SELECT project_id, 'browser', CAST(${shiftUtcHours(hour, 1)} AS TIMESTAMPTZ) FROM counted_hour
        ON CONFLICT (project_id, source) DO NOTHING
      )` : Prisma.empty}
      , scopes AS (
        SELECT daily.project_id, m.app, m.environment FROM daily
        JOIN "AnalyticsScopeMapping" m ON m.project_id = daily.project_id AND m.source = 'browser'
          AND m.source_key = ${origin} AND m.starts_at <= CAST(${now} AS TIMESTAMPTZ)
      ), scoped_units AS (
        SELECT 'day' AS unit, CAST(${day} || 'T00:00:00Z' AS TIMESTAMPTZ) AS bucket
        ${hourly ? Prisma.sql`UNION ALL SELECT 'hour', CAST(${hour} AS TIMESTAMPTZ)` : Prisma.empty}
      ), attributed AS (
        INSERT INTO "AnalyticsScopeBucket" (project_id, source, unit, bucket, app, environment, route_id, count)
        SELECT project_id, 'browser', unit, bucket, app, environment, ${routeId}, 1 FROM scopes CROSS JOIN scoped_units
        ORDER BY unit, bucket, app, environment
        ON CONFLICT (project_id, source, unit, bucket, app, environment, route_id) DO UPDATE
        SET count = "AnalyticsScopeBucket".count + 1
      )
      SELECT project_id FROM daily
    `;
    if (!affected.length) return reply.code(403).send({ error: "Collection not allowed" });
    return reply.code(204).send();
  });
}

export async function requireProjectAccess(
  request: FastifyRequest<{ Params: { projectId: string } }>, reply: FastifyReply,
): Promise<{ projectId: string; role: OrgRole } | null> {
  const session = await requireSessionUser(request, reply);
  if (!session) return null;
  const projectId = request.params.projectId.toLowerCase();
  if (!UUID.test(projectId)) {
    await reply.code(400).send({ error: "Invalid project ID" });
    return null;
  }
  const orgId = readOrganizationIdHeader(request);
  const project = await prisma.project.findFirst({
    where: { id: projectId, deleted_at: null, organization: { deleted_at: null, ...(orgId ? { id: orgId } : {}) } },
    select: { id: true },
  });
  const role = project ? await getMembershipRoleForProject(session.userId, project.id) : null;
  if (!role) {
    await reply.code(403).send({ error: "Project access denied" });
    return null;
  }
  return { projectId, role };
}

function settingsView(
  settings: { enabled: boolean; allowed_origins: string[]; routes: unknown } | null,
  role: OrgRole,
) {
  return {
    enabled: settings?.enabled ?? false, allowedOrigins: settings?.allowed_origins ?? [],
    routes: parseWebAnalyticsRoutes(settings?.routes),
    retentionDays: WEB_ANALYTICS_RETENTION_DAYS, canManageSettings: canManageMembers(role),
  };
}

export async function webAnalyticsManagementRoutes(app: FastifyInstance) {
  app.get<{ Params: { projectId: string } }>(`${MANAGED_PATH}/hourly`, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireProjectAccess(request, reply);
    if (!access) return;
    const query = splitAnalyticsScopeQuery(request.query);
    if (!query || (query.scope && Object.keys(query.unscoped).length)) return reply.code(400).send({ error: "Invalid hourly App or Env scope" });
    if (query.scope) return reply.send(await readScopedHourlyAnalytics(
      access.projectId, "browser", query.scope, projectEligibleForHourlyAnalytics(access.projectId),
    ));
    return reply.send(await readCompletedHourlyReport(access.projectId, "browser"));
  });

  app.get<{ Params: { projectId: string } }>(`${MANAGED_PATH}/settings`, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireProjectAccess(request, reply);
    if (!access) return;
    const settings = await prisma.webAnalyticsSettings.findUnique({ where: { project_id: access.projectId } });
    return reply.send(settingsView(settings, access.role));
  });

  app.put<{ Params: { projectId: string } }>(`${MANAGED_PATH}/settings`, { bodyLimit: 32 * 1024 }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireProjectAccess(request, reply);
    if (!access) return;
    if (!canManageMembers(access.role)) return reply.code(403).send({ error: "Only an organization owner can manage settings" });
    const result = webAnalyticsSettingsInput.safeParse(request.body);
    if (!result.success) return reply.code(400).send({ error: "Invalid web analytics settings" });
    const { enabled, allowedOrigins: allowed_origins, routes } = result.data;
    const data = { enabled, allowed_origins, routes };
    const settings = await prisma.webAnalyticsSettings.upsert({
      where: { project_id: access.projectId }, create: { project_id: access.projectId, ...data }, update: data,
    });
    return reply.send(settingsView(settings, access.role));
  });

  app.get<{ Params: { projectId: string } }>(MANAGED_PATH, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireProjectAccess(request, reply);
    if (!access) return;
    const query = splitAnalyticsScopeQuery(request.query);
    if (!query) return reply.code(400).send({ error: "Invalid App or Env scope" });
    const range = webAnalyticsReportRange(query.unscoped, new Date());
    if (!range) return reply.code(400).send({ error: `Select a valid UTC date range within the latest ${WEB_ANALYTICS_RETENTION_DAYS} days` });
    if (query.scope) return reply.send(await readScopedDailyAnalytics(access.projectId, "browser", query.scope, range));
    const where = { project_id: access.projectId, day: { gte: range.from, lte: range.to } };
    // One snapshot: a concurrent collection cannot make the daily and route totals disagree.
    const [dayRows, routeRows, settings] = await prisma.$transaction([
      prisma.webAnalyticsDaily.groupBy({ by: ["day"], where, orderBy: { day: "asc" }, _sum: { pageviews: true } }),
      prisma.webAnalyticsDaily.groupBy({ by: ["route_id"], where, orderBy: { route_id: "asc" }, _sum: { pageviews: true } }),
      prisma.webAnalyticsSettings.findUnique({ where: { project_id: access.projectId }, select: { routes: true } }),
    ], { isolationLevel: "RepeatableRead" });

    const daily = new Map(dayRows.map((row) => [utcDayString(row.day), Number(row._sum?.pageviews ?? 0n)]));
    const days = [];
    for (let d = range.from; d <= range.to; d = shiftUtcDays(d, 1)) {
      const date = utcDayString(d);
      days.push({ date, pageviews: daily.get(date) ?? 0 });
    }
    const configured = new Map(parseWebAnalyticsRoutes(settings?.routes).map((r) => [r.id, { ...r, pageviews: 0 }]));
    for (const row of routeRows) {
      const id = row.route_id;
      const r = configured.get(id) ?? { id, label: id, category: "Other", pageviews: 0 };
      configured.set(id, { ...r, pageviews: Number(row._sum?.pageviews ?? 0n) });
    }
    const routes = [...configured.values()].sort((a, b) => b.pageviews - a.pageviews || a.id.localeCompare(b.id));
    return reply.send({
      from: utcDayString(range.from), to: utcDayString(range.to), retentionDays: WEB_ANALYTICS_RETENTION_DAYS,
      totalPageviews: days.reduce((sum, d) => sum + d.pageviews, 0), days, routes,
    });
  });
}
