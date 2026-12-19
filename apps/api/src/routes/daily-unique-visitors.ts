import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { prisma } from "../lib/db.js";
import {
  canArmDailyUniqueActivation, configuredDailyUniquePilot, dailyUniqueKeyBinding, dailyUniquePilotDigestMatches, dailyUniqueReadinessInput,
  lockDailyUniquePilotProject, lockedDailyUniqueReadiness, readDailyUniquePilotCredential,
  reviewedDailyUniqueProfile, sameReviewedProfile, type DailyUniqueActivation, type DailyUniqueReadiness, type DailyUniqueReadinessRow,
} from "../lib/daily-unique-readiness.js";
import {
  DAILY_UNIQUE_RETENTION_DAYS,
  parseDailyUniqueFinalized, parseDailyUniqueReportRange,
} from "../lib/daily-unique-visitors.js";
import { canManageMembers } from "../lib/org-permissions.js";
import {
  createWebAnalyticsLimiter, DAILY_UNIQUE_VISITORS_FINALIZED_PATH, DAILY_UNIQUE_VISITORS_READINESS_PATH, shiftUtcDays, utcDay, utcDayString,
} from "../lib/web-analytics-config.js";
import { requireProjectAccess } from "./web-analytics.js";

const PROJECT_PATH = "/v1/projects/:projectId/daily-unique-visitors";
type Credential = NonNullable<ReturnType<typeof readDailyUniquePilotCredential>>;

export async function dailyUniqueProducerRoutes(app: FastifyInstance) {
  const limiter = createWebAnalyticsLimiter({ globalMax: 60, projectMax: 8 });
  const heartbeatLimiter = createWebAnalyticsLimiter({ globalMax: 30, projectMax: 4 });
  app.setErrorHandler((error, _request, reply) => {
    const status = typeof error === "object" && error !== null && "statusCode" in error &&
      typeof error.statusCode === "number" ? error.statusCode : undefined;
    if (status && status < 500) return reply.code(status).send({ error: "Invalid daily estimate request" });
    return reply.code(503).send({ error: "Daily estimate intake unavailable" });
  });

  async function onRequest(request: FastifyRequest, reply: FastifyReply, path: string, limit = limiter) {
    reply.header("Cache-Control", "no-store");
    if (!limit.allowGlobal(Date.now())) return reply.header("Retry-After", "60").code(429).send({ error: "Daily estimate intake limit" });
    if (request.url !== path || request.headers.origin !== undefined ||
      request.headers.cookie !== undefined || request.headers.referer !== undefined) {
      return reply.code(400).send({ error: "Invalid daily estimate request" });
    }
    const candidate = readDailyUniquePilotCredential(request.headers.authorization);
    const profile = candidate && reviewedDailyUniqueProfile(candidate.projectId);
    if (!candidate || !profile || !dailyUniquePilotDigestMatches(candidate.digest, profile.credentialDigest)) {
      return reply.code(401).send({ error: "Daily estimate pilot credential required" });
    }
    if (request.method === "POST" && request.headers["content-type"]?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
      return reply.code(415).send({ error: "Invalid daily estimate request" });
    }
  }

  app.post(DAILY_UNIQUE_VISITORS_READINESS_PATH, {
    bodyLimit: 256, logLevel: "silent",
    onRequest: (req, reply) => onRequest(req, reply, DAILY_UNIQUE_VISITORS_READINESS_PATH, heartbeatLimiter),
  }, async (request, reply) => {
    const candidate = readDailyUniquePilotCredential(request.headers.authorization)!;
    const attestation = dailyUniqueReadinessInput.safeParse(request.body);
    if (!attestation.success) return reply.code(400).send({ error: "Invalid host readiness signal" });
    const status = await prisma.$transaction(async tx => {
      const profile = reviewedDailyUniqueProfile(candidate.projectId);
      if (!profile || !dailyUniquePilotDigestMatches(candidate.digest, profile.credentialDigest) ||
        !await lockDailyUniquePilotProject(tx, candidate.projectId)) return 401;
      if (!heartbeatLimiter.allowProject(candidate.projectId, Date.now())) return 429;
      // The origin cannot create or change an operator-reviewed profile. The signal proves
      // liveness of a scoped publisher, not lawfulness or independently verified host controls.
      if (!sameReviewedProfile(profile, attestation.data)) return 403;
      const [previous] = await tx.$queryRaw<DailyUniqueReadinessRow[]>`
        SELECT profile_id, build_sha, first_eligible_day, key_binding, observed_at FROM "DailyUniquePilotReadiness"
        WHERE project_id = ${candidate.projectId} FOR UPDATE
      `;
      const now = new Date();
      if (!canArmDailyUniqueActivation(profile, previous, now)) return 403;
      const data = {
        profile_id: profile.profileId, build_sha: profile.buildSha,
        first_eligible_day: new Date(profile.firstEligibleDay + "T00:00:00Z"),
        key_binding: dailyUniqueKeyBinding(candidate.digest), observed_at: now,
      };
      await tx.dailyUniqueVisitorReadiness.upsert({
        where: { project_id: candidate.projectId },
        create: { project_id: candidate.projectId, ...data }, update: data,
      });
      return 204;
    });
    if (status === 204) return reply.code(204).send();
    if (status === 429) reply.header("Retry-After", "60");
    return reply.code(status).send({ error: status === 401 ? "Daily estimate credential required" :
      status === 429 ? "Host readiness intake limit" : "Host readiness profile not approved" });
  });

  app.get(DAILY_UNIQUE_VISITORS_FINALIZED_PATH, {
    onRequest: (req, reply) => onRequest(req, reply, DAILY_UNIQUE_VISITORS_FINALIZED_PATH), logLevel: "silent",
  }, async (request, reply) => {
    const candidate = readDailyUniquePilotCredential(request.headers.authorization)!;
    const capability = await prisma.$transaction(async tx => {
      const profile = reviewedDailyUniqueProfile(candidate.projectId);
      if (!profile || !dailyUniquePilotDigestMatches(candidate.digest, profile.credentialDigest) ||
        !await lockDailyUniquePilotProject(tx, candidate.projectId)) return { code: 401 } as const;
      if (!limiter.allowProject(candidate.projectId, Date.now())) return { code: 429 } as const;
      const readiness = await lockedDailyUniqueReadiness(tx, candidate.projectId, profile);
      if (readiness !== "ready") return { code: 200, available: false, enabled: false, firstEligibleDay: null, collectionMode: null } as const;
      return { code: 200, available: true, enabled: true, firstEligibleDay: profile.firstEligibleDay,
        collectionMode: profile.collectionMode } as const;
    });
    if (capability.code === 401) return reply.code(401).send({ error: "Daily estimate credential required" });
    if (capability.code === 429) return reply.header("Retry-After", "60").code(429).send({ error: "Daily estimate intake limit" });
    const { available, enabled, firstEligibleDay, collectionMode } = capability;
    return reply.send({ available, enabled, firstEligibleDay, collectionMode });
  });

  app.post(DAILY_UNIQUE_VISITORS_FINALIZED_PATH, {
    bodyLimit: 256, onRequest: (req, reply) => onRequest(req, reply, DAILY_UNIQUE_VISITORS_FINALIZED_PATH), logLevel: "silent",
  }, async (request, reply) => {
    const candidate: Credential = readDailyUniquePilotCredential(request.headers.authorization)!;
    const value = parseDailyUniqueFinalized(request.body, new Date());
    if (!value) return reply.code(400).send({ error: "Invalid finalized UTC day or estimate" });
    const status = await prisma.$transaction(async tx => {
      // Verify the independent pilot credential and hold the matched fresh readiness row until commit.
      const profile = reviewedDailyUniqueProfile(candidate.projectId);
      if (!profile || !dailyUniquePilotDigestMatches(candidate.digest, profile.credentialDigest) ||
        !await lockDailyUniquePilotProject(tx, candidate.projectId)) return 401;
      if (!limiter.allowProject(candidate.projectId, Date.now())) return 429;
      const readiness = await lockedDailyUniqueReadiness(tx, candidate.projectId, profile);
      if (readiness !== "ready" || utcDayString(value.day) < profile.firstEligibleDay) return 403;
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

function settingsState(readiness: DailyUniqueReadiness, profile: DailyUniqueActivation | null,
  collectionMode: DailyUniqueActivation["collectionMode"], now: Date,
) {
  const available = readiness === "ready";
  return { available, enabled: profile !== null,
    active: available && profile !== null && utcDayString(utcDay(now)) >= profile.firstEligibleDay,
    canManageSettings: false, readiness, firstEligibleDay: profile?.firstEligibleDay ?? null, collectionMode,
  };
}

export async function dailyUniqueManagementRoutes(app: FastifyInstance) {
  app.get<{ Params: { projectId: string } }>(`${PROJECT_PATH}/settings`, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireProjectAccess(request, reply);
    if (!access) return;
    if (!canManageMembers(access.role)) return reply.code(403).send({ error: "Only an organization owner can access private daily estimates" });
    const configured = configuredDailyUniquePilot(access.projectId);
    if (!configured) return reply.code(404).send({ error: "Daily estimates pilot not configured for this project" });
    const state = await prisma.$transaction(async tx => {
      const profile = reviewedDailyUniqueProfile(access.projectId);
      const readiness = await lockedDailyUniqueReadiness(tx, access.projectId, profile);
      return settingsState(readiness, profile, configured.collectionMode, new Date());
    });
    return reply.send(state);
  });

  app.get<{ Params: { projectId: string } }>(PROJECT_PATH, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireProjectAccess(request, reply);
    if (!access) return;
    if (!canManageMembers(access.role)) return reply.code(403).send({ error: "Only an organization owner can access private daily estimates" });
    const configured = configuredDailyUniquePilot(access.projectId);
    if (!configured) return reply.code(404).send({ error: "Daily estimates pilot not configured for this project" });
    const range = parseDailyUniqueReportRange(request.query, new Date());
    if (!range) return reply.code(400).send({ error: "Choose finalized UTC dates within the last 90 days" });
    const { from, to } = range;
    const rows = await prisma.dailyUniqueVisitorEstimate.findMany({
      where: { project_id: access.projectId, day: { gte: from, lte: to } },
      select: { day: true, status: true, estimate: true },
    });
    const seen = new Map(rows.map(({ day, status, estimate }) => [utcDayString(day), { status, estimate }]));
    const days = [];
    for (let cursor = from; cursor <= to; cursor = shiftUtcDays(cursor, 1)) {
      const day = utcDayString(cursor);
      days.push({ day, ...(seen.get(day) ?? { status: "no_data", estimate: null }) });
    }
    return reply.send({
      from: utcDayString(from), to: utcDayString(to), retentionDays: DAILY_UNIQUE_RETENTION_DAYS,
      collectionMode: configured.collectionMode, days,
    });
  });
}
