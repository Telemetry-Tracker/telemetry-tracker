import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { prisma } from "../lib/db.js";
import {
  DAILY_UNIQUE_RETENTION_DAYS, dailyUniqueProjectAllowed, dailyUniqueSettingsInput,
  parseDailyUniqueFinalized, parseDailyUniqueReportRange,
} from "../lib/daily-unique-visitors.js";
import { canManageMembers } from "../lib/org-permissions.js";
import {
  projectEligibleForServerRequests, readServerRequestCredential, serverRequestDigestMatches,
  serverRequestInstallBatchLimit, serverRequestInstallProjectScope, serverRequestIntakeEnabled,
} from "../lib/server-request-counts.js";
import {
  createWebAnalyticsLimiter, DAILY_UNIQUE_VISITORS_FINALIZED_PATH, shiftUtcDays, utcDay, utcDayString,
} from "../lib/web-analytics-config.js";
import { requireProjectAccess } from "./web-analytics.js";

const PROJECT_PATH = "/v1/projects/:projectId/daily-unique-visitors";
const available = (id: string) => dailyUniqueProjectAllowed(id) && serverRequestIntakeEnabled() &&
  serverRequestInstallBatchLimit() !== null && projectEligibleForServerRequests(serverRequestInstallProjectScope(), id);

type Credential = NonNullable<ReturnType<typeof readServerRequestCredential>>;

export async function dailyUniqueProducerRoutes(app: FastifyInstance) {
  const limiter = createWebAnalyticsLimiter({ globalMax: 60, projectMax: 8 });
  app.setErrorHandler((error, _request, reply) => {
    const status = typeof error === "object" && error !== null && "statusCode" in error &&
      typeof error.statusCode === "number" ? error.statusCode : undefined;
    if (status && status < 500) return reply.code(status).send({ error: "Invalid daily estimate request" });
    return reply.code(503).send({ error: "Daily estimate intake unavailable" });
  });

  async function onRequest(request: FastifyRequest, reply: FastifyReply) {
    reply.header("Cache-Control", "no-store");
    if (!limiter.allowGlobal(Date.now())) return reply.header("Retry-After", "60").code(429).send({ error: "Daily estimate intake limit" });
    if (request.url !== DAILY_UNIQUE_VISITORS_FINALIZED_PATH || request.headers.origin !== undefined ||
      request.headers.cookie !== undefined || request.headers.referer !== undefined) {
      return reply.code(400).send({ error: "Invalid daily estimate request" });
    }
    const candidate = readServerRequestCredential(request.headers.authorization);
    if (!candidate || !available(candidate.projectId)) return reply.code(401).send({ error: "Daily estimate credential required" });
    if (request.method === "POST" && request.headers["content-type"]?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
      return reply.code(415).send({ error: "Invalid daily estimate request" });
    }
  }

  app.get(DAILY_UNIQUE_VISITORS_FINALIZED_PATH, { onRequest, logLevel: "silent" }, async (request, reply) => {
    const candidate = readServerRequestCredential(request.headers.authorization)!;
    const source = await prisma.serverRequestSettings.findFirst({
      where: { project_id: candidate.projectId, enabled: true, project: { deleted_at: null, organization: { deleted_at: null } } },
      select: { token_digest: true, project: { select: { daily_unique_visitor_settings: { select: { enabled: true, first_eligible_day: true } } } } },
    });
    if (!source || !serverRequestDigestMatches(candidate.digest, source.token_digest)) {
      return reply.code(401).send({ error: "Daily estimate credential required" });
    }
    if (!limiter.allowProject(candidate.projectId, Date.now())) return reply.header("Retry-After", "60").code(429).send({ error: "Daily estimate intake limit" });
    const settings = source.project.daily_unique_visitor_settings;
    return reply.send({ available: true, enabled: settings?.enabled ?? false,
      firstEligibleDay: settings?.enabled && settings.first_eligible_day ? utcDayString(settings.first_eligible_day) : null,
    });
  });

  app.post(DAILY_UNIQUE_VISITORS_FINALIZED_PATH, { bodyLimit: 256, onRequest, logLevel: "silent" }, async (request, reply) => {
    const candidate: Credential = readServerRequestCredential(request.headers.authorization)!;
    const value = parseDailyUniqueFinalized(request.body, new Date());
    if (!value) return reply.code(400).send({ error: "Invalid finalized UTC day or estimate" });
    const status = await prisma.$transaction(async tx => {
      // Re-check the exact source token, project status and opt-in under locks until the upsert commits.
      const [source] = await tx.$queryRaw<{ token_digest: string | null }[]>`
        SELECT s.token_digest FROM "ServerRequestSettings" s
        JOIN "Project" p ON p.id = s.project_id
        JOIN "Organization" o ON o.id = p.organization_id
        WHERE s.project_id = ${candidate.projectId} AND s.enabled AND p.deleted_at IS NULL AND o.deleted_at IS NULL
        FOR SHARE OF s, p, o
      `;
      if (!source || !serverRequestDigestMatches(candidate.digest, source.token_digest)) return 401;
      const [setting] = await tx.$queryRaw<{ enabled: boolean; eligible: boolean }[]>`
        SELECT enabled, first_eligible_day <= CAST(${utcDayString(value.day)} AS DATE) AS eligible
        FROM "DailyUniqueVisitorSettings" WHERE project_id = ${candidate.projectId}
        FOR SHARE
      `;
      if (!limiter.allowProject(candidate.projectId, Date.now())) return 429;
      if (!setting?.enabled || !setting.eligible) return 403;
      const rows = await tx.dailyUniqueVisitorEstimate.createMany({
        data: { project_id: candidate.projectId, ...value }, skipDuplicates: true,
      });
      if (rows.count === 1) return 204;
      const previous = await tx.dailyUniqueVisitorEstimate.findUniqueOrThrow({
        where: { project_id_day: { project_id: candidate.projectId, day: value.day } },
        select: { estimate: true, status: true },
      });
      return previous.status === value.status && previous.estimate === value.estimate ? 204 : 409;
    });
    if (status === 204) return reply.code(204).send();
    if (status === 429) reply.header("Retry-After", "60");
    return reply.code(status).send({ error:
      status === 429 ? "Daily estimate intake limit" : status === 401 ? "Daily estimate credential required" :
      status === 403 ? "Daily estimates are disabled or this date precedes collection" : "Finalized daily estimate is immutable",
    });
  });
}

async function installationReady(id: string) {
  if (!available(id)) return false;
  const producer = await prisma.serverRequestSettings.findUnique({
    where: { project_id: id }, select: { enabled: true, token_digest: true },
  });
  return producer?.enabled === true && producer.token_digest !== null;
}

export async function dailyUniqueManagementRoutes(app: FastifyInstance) {
  app.get<{ Params: { projectId: string } }>(`${PROJECT_PATH}/settings`, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireProjectAccess(request, reply);
    if (!access) return;
    if (!canManageMembers(access.role)) return reply.code(403).send({ error: "Only an organization owner can access private daily estimates" });
    const canManageSettings = true;
    if (!await installationReady(access.projectId)) return reply.send({ available: false, enabled: false, canManageSettings });
    const setting = await prisma.dailyUniqueVisitorSettings.findUnique({
      where: { project_id: access.projectId }, select: { enabled: true },
    });
    return reply.send({ available: true, enabled: setting?.enabled ?? false, canManageSettings });
  });

  app.put<{ Params: { projectId: string } }>(`${PROJECT_PATH}/settings`, { bodyLimit: 256 }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireProjectAccess(request, reply);
    if (!access) return;
    if (!canManageMembers(access.role)) return reply.code(403).send({ error: "Only an organization owner can manage settings" });
    const result = dailyUniqueSettingsInput.safeParse(request.body);
    if (!result.success) return reply.code(400).send({ error: "Invalid daily estimate settings" });
    const ready = await installationReady(access.projectId);
    if (result.data.enabled && !ready) return reply.code(409).send({ error: "Daily estimate collection is not available" });
    if (result.data.enabled) {
      // The first complete day is tomorrow; neither a partial opt-in day nor old history can be finalized.
      const firstDay = utcDayString(shiftUtcDays(utcDay(new Date()), 1));
      await prisma.$executeRaw`
        INSERT INTO "DailyUniqueVisitorSettings" (project_id, enabled, first_eligible_day)
        VALUES (${access.projectId}, TRUE, CAST(${firstDay} AS DATE))
        ON CONFLICT (project_id) DO UPDATE SET enabled = TRUE, first_eligible_day =
          CASE WHEN "DailyUniqueVisitorSettings".enabled THEN "DailyUniqueVisitorSettings".first_eligible_day
            ELSE excluded.first_eligible_day END
      `;
    } else {
      await prisma.dailyUniqueVisitorSettings.updateMany({ where: { project_id: access.projectId }, data: { enabled: false } });
    }
    return reply.send({ available: ready, enabled: ready && result.data.enabled, canManageSettings: true });
  });

  app.get<{ Params: { projectId: string } }>(PROJECT_PATH, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireProjectAccess(request, reply);
    if (!access) return;
    if (!canManageMembers(access.role)) return reply.code(403).send({ error: "Only an organization owner can access private daily estimates" });
    const range = parseDailyUniqueReportRange(request.query, new Date());
    if (!range) return reply.code(400).send({ error: "Choose finalized UTC dates within the last 90 days" });
    const { from, to } = range;
    const rows = dailyUniqueProjectAllowed(access.projectId) ? await prisma.dailyUniqueVisitorEstimate.findMany({
      where: { project_id: access.projectId, day: { gte: from, lte: to } },
      select: { day: true, status: true, estimate: true },
    }) : [];
    const seen = new Map(rows.map(({ day, status, estimate }) => [utcDayString(day), { status, estimate }]));
    const days = [];
    for (let cursor = from; cursor <= to; cursor = shiftUtcDays(cursor, 1)) {
      const day = utcDayString(cursor);
      days.push({ day, ...(seen.get(day) ?? { status: "no_data", estimate: null }) });
    }
    return reply.send({ from: utcDayString(from), to: utcDayString(to), retentionDays: DAILY_UNIQUE_RETENTION_DAYS, days });
  });
}
