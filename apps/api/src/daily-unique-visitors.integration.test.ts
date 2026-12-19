import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { pruneDailyUniqueVisitors } from "./jobs/daily-unique-visitors-retention.js";
import { parseDailyUniqueFinalized, parseDailyUniqueReportRange } from "./lib/daily-unique-visitors.js";
import { prisma } from "./lib/db.js";
import {
  DAILY_UNIQUE_ACTIVATION_ENV as soleControl, DAILY_UNIQUE_PROFILE_ENV as staticProfile,
  readDailyUniquePilotCredential, reviewedDailyUniqueProfile,
} from "./lib/daily-unique-readiness.js";
import { hashPassword } from "./lib/password.js";
import { issueServerRequestCredential, readServerRequestCredential } from "./lib/server-request-counts.js";
import { analyticsIntakePath, DAILY_UNIQUE_VISITORS_FINALIZED_PATH as producer, DAILY_UNIQUE_VISITORS_READINESS_PATH as readiness, redactCollectorNotFoundLog } from "./lib/web-analytics-config.js";

const projectId = randomUUID();
const otherId = randomUUID();
const pilotCredential = (id: string) => {
  const token = `TTDUP1.${id}.${randomBytes(32).toString("base64url")}`;
  return { token, digest: createHash("sha256").update(token).digest("hex") };
};
const keys = [pilotCredential(projectId), pilotCredential(otherId)];
const documentCredential = issueServerRequestCredential(projectId);
const profile = {
  credentialDigest: keys[0].digest,
  projectId, profileId: "consented-owner-pilot-fixture", buildSha: "a".repeat(40),
  firstEligibleDay: "2026-12-20", collectionMode: "owner-consented-pilot",
};
const { profileId, buildSha, collectionMode } = profile;
const attestation = { profileId, buildSha, collectionMode };

it("only accepts yesterday's strict minimized finalization and a 90-completed-day report", () => {
  const now = new Date("2026-12-21T00:03:00Z");
  const payload = { day: "2026-12-20", estimate: 10, completeness: "complete" };
  expect(parseDailyUniqueFinalized(payload, now)).toMatchObject({ estimate: 10, status: "available" });
  for (const estimate of [0, 1, 2, 9]) {
    expect(parseDailyUniqueFinalized({ ...payload, estimate }, now)).toMatchObject({ estimate, status: "available" });
  }
  expect(parseDailyUniqueFinalized({ ...payload, estimate: null, completeness: "incomplete" }, now)).toMatchObject({ estimate: null, status: "incomplete" });
  for (const patch of [
    { day: "2026-12-21" }, { day: "2026-12-19" }, { day: "2026-12-20T00:00:00Z" }, { day: "2026-02-31" },
    { estimate: null }, { estimate: -1 }, { estimate: 3.1 }, { estimate: 1e9 + 1 }, { completeness: "incomplete" },
    { ip: "192.0.2.1" }, { visitor: "test" }, { sketch: [] }, { userAgent: "test" }, { projectId },
  ]) expect(parseDailyUniqueFinalized({ ...payload, ...patch }, now)).toBeNull();

  expect(parseDailyUniqueReportRange({ from: "2026-09-22", to: "2026-12-20" }, now)).toBeTruthy();
  for (const query of [
    { from: "2026-09-21", to: "2026-12-20" }, { from: "2026-09-22", to: "2026-12-21" },
    { from: "2026-09-22", to: "2026-12-20", visitors: true }, { to: "2026-12-20" },
  ]) expect(parseDailyUniqueReportRange(query, now)).toBeNull();
  const config = JSON.stringify(profile);
  expect(reviewedDailyUniqueProfile(projectId, "true", config)).toEqual(profile);
  expect(reviewedDailyUniqueProfile(otherId, "true", config)).toBeNull();
  for (const flag of ["", "false", "true ", "TRUE", "1", config]) {
    expect(reviewedDailyUniqueProfile(projectId, flag, config)).toBeNull();
  }
  for (const raw of ["", "all", "typo", "true", JSON.stringify({ ...profile, firstEligibleDay: "2026-02-31" }),
    JSON.stringify([profile]), JSON.stringify({ ...profile, ready: true }),
    JSON.stringify({ ...profile, collectionMode: "reviewed-general" }),
    JSON.stringify({ ...profile, collectionMode: "synthetic-only" }),
    JSON.stringify({ ...profile, profileId: "non-fixture-host" }),
    JSON.stringify({ ...profile, collectionMode: undefined })]) {
    expect(reviewedDailyUniqueProfile(projectId, "true", raw)).toBeNull();
  }
  const synthetic = { ...profile, profileId: "synthetic-rehearsal-host", collectionMode: "synthetic-only" };
  expect(reviewedDailyUniqueProfile(projectId, "true", JSON.stringify(synthetic), "test")).toEqual(synthetic);
  expect(reviewedDailyUniqueProfile(projectId, "true", JSON.stringify(synthetic), "production")).toBeNull();
  expect(reviewedDailyUniqueProfile(projectId, "true", JSON.stringify(synthetic), "development")).toBeNull();
  const reviewedGeneral = { ...profile, profileId: "separately-reviewed-host", collectionMode: "reviewed-general" };
  expect(reviewedDailyUniqueProfile(projectId, "true", JSON.stringify(reviewedGeneral), "production")).toBeNull();
  expect(reviewedDailyUniqueProfile(projectId, "true", JSON.stringify(reviewedGeneral), "test")).toBeNull();
  expect(reviewedDailyUniqueProfile(projectId, "true", config, "production")).toEqual(profile);
  expect(reviewedDailyUniqueProfile(projectId, "true", JSON.stringify({ ...profile, credentialDigest: undefined }))).toBeNull();
  expect(readDailyUniquePilotCredential(`Bearer ${keys[0].token}`)).toEqual({ projectId, digest: keys[0].digest });
  expect(readDailyUniquePilotCredential(`Bearer ${documentCredential.token}`)).toBeNull();
  expect(readServerRequestCredential(`Bearer ${keys[0].token}`)).toBeNull();
  expect(analyticsIntakePath(producer + "?private=fixture")).toBe(producer);
  expect(analyticsIntakePath(readiness + "?private=fixture")).toBe(readiness);
  expect(redactCollectorNotFoundLog(JSON.stringify({msg:`Route DELETE:${producer}?private=fixture not found`}) + "\n"))
    .not.toContain("private=");
});

describe.skipIf(process.env.RUN_DB_INTEGRATION_TESTS !== "true")("daily estimates isolated through real HTTP/PostgreSQL", () => {
  let app: FastifyInstance;
  const orgId = randomUUID(), externalOrg = randomUUID();
  const users = { owner: randomUUID(), viewer: randomUUID(), editor: randomUUID(), outsider: randomUUID() };
  const tokens: Record<string, string> = {};
  const root = `/api/v1/projects/${projectId}/daily-unique-visitors`;
  const setting = root + "/settings";
  const request = (method: "GET" | "PUT", url: string, who?: keyof typeof users, payload?: object) =>
    app.inject({ method, url, headers: who ? { authorization: `Bearer ${tokens[who]}` } : {}, ...(payload ? { payload } : {}) });
  const machine = (method: "GET" | "POST", payload?: object, token = keys[0].token, extra = {}) => app.inject({
    method, url: producer, headers: { authorization: `Bearer ${token}`, ...(payload ? { "content-type": "application/json" } : {}), ...extra },
    ...(payload ? { payload } : {}),
  });
  const heartbeat = (payload: object = attestation, token = keys[0].token, extra = {}) => app.inject({
    method: "POST", url: readiness, headers: { authorization: `Bearer ${token}`,
      "content-type": "application/json", ...extra }, payload,
  });
  const approve = (value: object = profile) => {
    vi.stubEnv(staticProfile, JSON.stringify(value));
    vi.stubEnv(soleControl, "true");
  };
  const setTime = (when: string) => vi.setSystemTime(new Date(when));
  const result = (day: string, estimate: number | null, completeness = "complete") => ({ day, estimate, completeness });

  beforeAll(async () => {
    // Previous configuration switches must be neither required nor sufficient.
    vi.stubEnv("TT_SERVER_REQUEST_COUNTS_ENABLED", "false");
    vi.stubEnv("TT_SERVER_REQUEST_COUNTS_ALLOWED_PROJECT_IDS", otherId);
    vi.stubEnv("TT_DAILY_UNIQUE_VISITORS_PROJECT_IDS", projectId);
    vi.stubEnv(staticProfile, JSON.stringify(profile));
    vi.stubEnv(soleControl, "false");
    vi.useFakeTimers({ toFake: ["Date"] });
    setTime("2026-12-19T13:30:00Z");
    await prisma.organization.createMany({ data: [{ id: orgId, name: "Synthetic Analytics" }, { id: externalOrg, name: "Foreign Analytics" }] });
    await prisma.project.createMany({ data: [{ id: projectId, name: "Synthetic", slug: "test-daily-uniques", organization_id: orgId },
      { id: otherId, name: "Unconfigured sibling", slug: "sibling-daily-uniques", organization_id: orgId }] });
    expect(await prisma.serverRequestSettings.findUnique({ where: { project_id: projectId } })).toBeNull();
    app = await createApp();
    for (const [who, id] of Object.entries(users)) {
      const email = `daily-uniques-${id}@example.test`, password = "test-daily-uniques-auth";
      await prisma.user.create({ data: { id, email, password_hash: hashPassword(password),
        memberships: { create: { organization_id: who === "outsider" ? externalOrg : orgId, role: who === "viewer" ? "VIEWER" : who === "editor" ? "EDITOR" : "OWNER" } } } });
      const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password } });
      expect(res.statusCode).toBe(200);
      tokens[who] = res.json().sessionId;
    }
  }, 30_000);

  afterAll(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await app?.close();
    await prisma.organization.deleteMany({ where: { id: { in: [orgId, externalOrg] } } });
    await prisma.user.deleteMany({ where: { id: { in: Object.values(users) } } });
    await prisma.$disconnect();
  });

  it("only the exact central setting plus a scoped host heartbeat can schedule the next full UTC day", async () => {
    expect((await request("GET", setting)).statusCode).toBe(401);
    expect((await request("GET", setting, "outsider")).statusCode).toBe(403);
    expect((await request("GET", setting, "viewer")).statusCode).toBe(403);
    const sibling = `/api/v1/projects/${otherId}/daily-unique-visitors`;
    expect((await request("GET", sibling + "/settings", "owner")).statusCode).toBe(404);
    expect((await request("GET", sibling + "?from=2026-12-18&to=2026-12-18", "owner")).statusCode).toBe(404);
    expect((await request("GET", setting, "owner")).json()).toEqual({
      available: false, enabled: false, active: false, canManageSettings: false, readiness: "unapproved", firstEligibleDay: null, collectionMode,
    });
    expect((await heartbeat()).statusCode).toBe(401);
    expect((await machine("GET")).statusCode).toBe(401);
    approve();
    expect((await request("GET", setting, "owner")).json()).toEqual({
      available: false, enabled: true, active: false, canManageSettings: false, readiness: "pending", firstEligibleDay: "2026-12-20", collectionMode,
    });
    expect((await machine("GET")).json()).toEqual({ available: false, enabled: false, firstEligibleDay: null, collectionMode: null });
    expect((await heartbeat(attestation, keys[1].token)).statusCode).toBe(401);
    expect((await heartbeat(attestation, pilotCredential(projectId).token)).statusCode).toBe(401);
    expect((await heartbeat({ ...attestation, profileId: "wrong" })).statusCode).toBe(403);
    expect((await heartbeat({ ...attestation, buildSha: "b".repeat(40) })).statusCode).toBe(403);
    expect((await heartbeat({ ...attestation, collectionMode: "synthetic-only" })).statusCode).toBe(403);
    expect((await heartbeat({ ...attestation, collectionMode: "reviewed-general" })).statusCode).toBe(400);
    expect((await heartbeat({ profileId, buildSha })).statusCode).toBe(400);
    expect((await heartbeat({ ...attestation, ip: "192.0.2.1" })).statusCode).toBe(400);
    expect((await heartbeat(attestation, keys[0].token, { origin: "https://not-allowed.test" })).statusCode).toBe(400);
    expect((await heartbeat()).statusCode).toBe(204);
    // This project's ordinary collector can have a real credential without authorizing the pilot.
    await prisma.serverRequestSettings.create({ data: { project_id: projectId, enabled: true, token_digest: documentCredential.digest } });
    expect((await heartbeat(attestation, documentCredential.token)).statusCode).toBe(401);
    expect((await machine("GET", undefined, documentCredential.token)).statusCode).toBe(401);
    expect((await request("GET", setting, "owner")).json()).toEqual({
      available: true, enabled: true, active: false, canManageSettings: false, readiness: "ready", firstEligibleDay: "2026-12-20", collectionMode,
    });
    expect([404, 405]).toContain((await request("PUT", setting, "owner", { enabled: false })).statusCode);
    expect((await machine("GET")).json()).toEqual({ available: true, enabled: true, firstEligibleDay: "2026-12-20", collectionMode });
    expect((await machine("POST", result("2026-12-18", 22))).statusCode).toBe(403);
    expect((await request("GET", `${root}?from=2026-12-18&to=2026-12-18`, "viewer")).statusCode).toBe(403);
    const authenticated = await request("GET", `${root}?from=2026-12-18&to=2026-12-18`, "owner");
    expect(authenticated.statusCode).toBe(200);
    expect(authenticated.headers["cache-control"]).toContain("no-store");
    expect(authenticated.json().days).toEqual([{ day: "2026-12-18", estimate: null, status: "no_data" }]);
  });

  it("retains finalized 0, 1 and 2 exactly for owners; only identical final results can retry", async () => {
    setTime("2026-12-21T01:00:00Z");
    expect((await heartbeat()).statusCode).toBe(204);
    expect((await machine("POST", result("2026-12-20", 0), keys[0].token, { origin: "https://not-allowed.test" })).statusCode).toBe(400);
    expect((await machine("POST", { ...result("2026-12-20", 0), sketch: ["forbidden"] })).statusCode).toBe(400);
    const deliveries = await Promise.all([machine("POST", result("2026-12-20", 0)), machine("POST", result("2026-12-20", 0))]);
    expect(deliveries.map(r => r.statusCode)).toEqual([204, 204]);
    expect((await machine("POST", result("2026-12-20", null))).statusCode).toBe(400);
    expect((await machine("POST", result("2026-12-20", 1))).statusCode).toBe(409);
    expect(await prisma.dailyUniqueVisitorEstimate.findMany({ where: { project_id: projectId } })).toEqual([
      { project_id: projectId, day: new Date("2026-12-20T00:00:00Z"), estimate: 0, status: "available" },
    ]);
    setTime("2026-12-22T01:00:00Z");
    expect((await heartbeat()).statusCode).toBe(204);
    expect((await machine("POST", result("2026-12-21", 1))).statusCode).toBe(204);
    setTime("2026-12-23T01:00:00Z");
    expect((await heartbeat()).statusCode).toBe(204);
    expect((await machine("POST", result("2026-12-22", 2))).statusCode).toBe(204);
    expect((await machine("POST", result("2026-12-22", 3))).statusCode).toBe(409);
    setTime("2026-12-24T01:00:00Z");
    expect((await heartbeat()).statusCode).toBe(204);
    expect((await machine("POST", result("2026-12-23", null, "incomplete"))).statusCode).toBe(204);
    expect((await machine("POST", result("2026-12-23", 2))).statusCode).toBe(409);
    expect((await machine("POST", result("2026-12-22", 2))).statusCode).toBe(400);
    const range = `${root}?from=2026-12-19&to=2026-12-23`;
    expect((await request("GET", range, "owner")).json().days).toEqual([
      { day: "2026-12-19", estimate: null, status: "no_data" },
      { day: "2026-12-20", estimate: 0, status: "available" },
      { day: "2026-12-21", estimate: 1, status: "available" },
      { day: "2026-12-22", estimate: 2, status: "available" },
      { day: "2026-12-23", estimate: null, status: "incomplete" },
    ]);
    for (const role of ["viewer", "editor", "outsider"] as const) {
      expect((await request("GET", range, role)).statusCode).toBe(403);
      expect((await request("GET", setting, role)).statusCode).toBe(403);
    }
  });

  it("expires exactly at TTL, refuses rotation and unarmed past dates, and retains owner history when off", async () => {
    setTime("2026-12-24T01:04:59.999Z");
    expect((await request("GET", setting, "owner")).json()).toMatchObject({ active: true, readiness: "ready" });
    setTime("2026-12-24T01:05:00Z");
    expect((await request("GET", setting, "owner")).json()).toMatchObject({ active: false, enabled: true, readiness: "pending" });
    expect((await machine("GET")).json()).toEqual({ available: false, enabled: false, firstEligibleDay: null, collectionMode: null });
    expect((await machine("POST", result("2026-12-23", null, "incomplete"))).statusCode).toBe(403);
    expect((await heartbeat()).statusCode).toBe(204);

    const rotated = pilotCredential(projectId);
    approve({ ...profile, credentialDigest: rotated.digest });
    expect(await prisma.serverRequestSettings.findUnique({ where: { project_id: projectId } }))
      .toMatchObject({ enabled: true, token_digest: documentCredential.digest });
    expect((await heartbeat()).statusCode).toBe(401);
    expect((await machine("GET", undefined, rotated.token)).json().enabled).toBe(false);
    expect((await heartbeat(attestation, rotated.token)).statusCode).toBe(204);
    expect((await machine("GET", undefined, rotated.token)).json().enabled).toBe(true);
    // A changed reviewed build/date is not allowed to use the old armed day or heartbeat.
    const newBuild = "b".repeat(40);
    approve({ ...profile, buildSha: newBuild, credentialDigest: rotated.digest });
    expect((await request("GET", setting, "owner")).json()).toMatchObject({ active: false, readiness: "pending" });
    expect((await heartbeat({ profileId, buildSha: newBuild, collectionMode }, rotated.token)).statusCode).toBe(403);
    vi.stubEnv(staticProfile, JSON.stringify({ ...profile, bypass: true }));
    expect((await request("GET", setting, "owner")).statusCode).toBe(404);
    vi.stubEnv(staticProfile, JSON.stringify({ ...profile, credentialDigest: rotated.digest }));
    vi.stubEnv(soleControl, "false");
    expect((await request("GET", setting, "owner")).json()).toMatchObject({ enabled: false, active: false, collectionMode });
    expect((await machine("GET", undefined, rotated.token)).statusCode).toBe(401);
    expect((await machine("POST", result("2026-12-23", null, "incomplete"), rotated.token)).statusCode).toBe(401);
    expect((await request("GET", `${root}?from=2026-12-22&to=2026-12-22`, "owner")).json().days[0]).toEqual({
      day: "2026-12-22", estimate: 2, status: "available",
    });
  });

  it("prunes only finalized estimates outside the 90-day boundary and rejects null complete values in the database", async () => {
    const now = new Date("2026-12-21T12:00:00Z");
    const boundary = new Date("2026-09-22T00:00:00Z"), expired = new Date("2026-09-21T00:00:00Z");
    const base = { project_id: projectId, estimate: null, status: "incomplete" };
    await expect(prisma.dailyUniqueVisitorEstimate.create({ data: { ...base, day: expired, estimate: 3 } })).rejects.toThrow();
    await expect(prisma.dailyUniqueVisitorEstimate.create({ data: { ...base, day: expired, status: "available" } })).rejects.toThrow();
    await prisma.dailyUniqueVisitorEstimate.createMany({ data: [{ ...base, day: boundary }, { ...base, day: expired }] });
    await prisma.webAnalyticsDaily.create({ data: { project_id: projectId, day: expired, route_id: "example", pageviews: 1n } });
    await prisma.serverRequestDaily.create({ data: { project_id: projectId, day: expired, route_id: "example", document_requests: 1n } });
    expect(await pruneDailyUniqueVisitors(prisma, { now, dryRun: true })).toBe(1);
    expect(await pruneDailyUniqueVisitors(prisma, { now })).toBe(1);
    expect(await prisma.dailyUniqueVisitorEstimate.count({ where: { project_id: projectId, day: boundary } })).toBe(1);
    expect(await prisma.webAnalyticsDaily.count({ where: { project_id: projectId } })).toBe(1);
    expect(await prisma.serverRequestDaily.count({ where: { project_id: projectId } })).toBe(1);
  });
});
