import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { pruneDailyUniqueVisitors } from "./jobs/daily-unique-visitors-retention.js";
import { dailyUniqueProjectAllowed, parseDailyUniqueFinalized, parseDailyUniqueReportRange } from "./lib/daily-unique-visitors.js";
import { prisma } from "./lib/db.js";
import { hashPassword } from "./lib/password.js";
import { issueServerRequestCredential } from "./lib/server-request-counts.js";
import { analyticsIntakePath, DAILY_UNIQUE_VISITORS_FINALIZED_PATH as producer, redactCollectorNotFoundLog } from "./lib/web-analytics-config.js";

const projectId = randomUUID();
const otherId = randomUUID();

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
  expect(dailyUniqueProjectAllowed(projectId, `${projectId},${otherId}`)).toBe(true);
  for (const scope of ["", "all", "typo", `${projectId},typo`, `${projectId},${projectId}`, projectId.toUpperCase()]) {
    expect(dailyUniqueProjectAllowed(projectId, scope)).toBe(false);
  }
  expect(analyticsIntakePath(producer + "?private=fixture")).toBe(producer);
  expect(redactCollectorNotFoundLog(JSON.stringify({msg:`Route DELETE:${producer}?private=fixture not found`}) + "\n"))
    .not.toContain("private=");
});

describe.skipIf(process.env.RUN_DB_INTEGRATION_TESTS !== "true")("daily estimates isolated through real HTTP/PostgreSQL", () => {
  let app: FastifyInstance;
  const orgId = randomUUID(), externalOrg = randomUUID();
  const users = { owner: randomUUID(), viewer: randomUUID(), editor: randomUUID(), outsider: randomUUID() };
  const keys = [issueServerRequestCredential(projectId), issueServerRequestCredential(otherId)];
  const tokens: Record<string, string> = {};
  const root = `/api/v1/projects/${projectId}/daily-unique-visitors`;
  const setting = root + "/settings";
  const request = (method: "GET" | "PUT", url: string, who?: keyof typeof users, payload?: object) =>
    app.inject({ method, url, headers: who ? { authorization: `Bearer ${tokens[who]}` } : {}, ...(payload ? { payload } : {}) });
  const machine = (method: "GET" | "POST", payload?: object, token = keys[0].token, extra = {}) => app.inject({
    method, url: producer, headers: { authorization: `Bearer ${token}`, ...(payload ? { "content-type": "application/json" } : {}), ...extra },
    ...(payload ? { payload } : {}),
  });
  const setTime = (when: string) => vi.setSystemTime(new Date(when));
  const result = (day: string, estimate: number | null, completeness = "complete") => ({ day, estimate, completeness });

  beforeAll(async () => {
    vi.stubEnv("TT_SERVER_REQUEST_COUNTS_ENABLED", "true");
    vi.stubEnv("TT_SERVER_REQUEST_COUNTS_ALLOWED_PROJECT_IDS", `${projectId},${otherId}`);
    vi.stubEnv("TT_DAILY_UNIQUE_VISITORS_PROJECT_IDS", "");
    vi.useFakeTimers({ toFake: ["Date"] });
    setTime("2026-12-19T13:30:00Z");
    await prisma.organization.createMany({ data: [{ id: orgId, name: "Synthetic Analytics" }, { id: externalOrg, name: "Foreign Analytics" }] });
    await prisma.project.createMany({ data: [{ id: projectId, name: "Synthetic", slug: "test-daily-uniques", organization_id: orgId },
      { id: otherId, name: "Foreign", slug: "foreign-daily-uniques", organization_id: externalOrg }] });
    await prisma.serverRequestSettings.createMany({ data: [
      { project_id: projectId, enabled: true, token_digest: keys[0].digest },
      { project_id: otherId, enabled: true, token_digest: keys[1].digest },
    ] });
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

  it("fails closed by default, denies foreign scopes, and waits for a new full day after opt-in", async () => {
    expect((await request("GET", setting)).statusCode).toBe(401);
    expect((await request("GET", setting, "outsider")).statusCode).toBe(403);
    expect((await request("GET", setting, "owner")).json()).toEqual({ available: false, enabled: false, canManageSettings: true });
    expect((await request("PUT", setting, "owner", { enabled: true })).statusCode).toBe(409);
    expect((await machine("GET")).statusCode).toBe(401);
    vi.stubEnv("TT_DAILY_UNIQUE_VISITORS_PROJECT_IDS", projectId);
    expect((await machine("GET", undefined, keys[1].token)).statusCode).toBe(401);
    expect((await request("PUT", setting, "viewer", { enabled: true })).statusCode).toBe(403);
    expect((await machine("GET")).json()).toEqual({ available: true, enabled: false, firstEligibleDay: null });
    expect((await request("PUT", setting, "owner", { enabled: true, anything: "no" })).statusCode).toBe(400);
    expect((await request("PUT", setting, "owner", { enabled: true })).json()).toEqual({ available: true, enabled: true, canManageSettings: true });
    expect((await machine("GET")).json()).toEqual({ available: true, enabled: true, firstEligibleDay: "2026-12-20" });
    expect((await machine("POST", result("2026-12-18", 22))).statusCode).toBe(403);
    expect((await request("GET", setting, "viewer")).statusCode).toBe(403);
    expect((await request("GET", `${root}?from=2026-12-18&to=2026-12-18`, "viewer")).statusCode).toBe(403);
    const authenticated = await request("GET", `${root}?from=2026-12-18&to=2026-12-18`, "owner");
    expect(authenticated.statusCode).toBe(200);
    expect(authenticated.headers["cache-control"]).toContain("no-store");
    expect(authenticated.json().days).toEqual([{ day: "2026-12-18", estimate: null, status: "no_data" }]);
  });

  it("retains finalized 0, 1 and 2 exactly for owners; only identical final results can retry", async () => {
    setTime("2026-12-21T01:00:00Z");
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
    expect((await machine("POST", result("2026-12-21", 1))).statusCode).toBe(204);
    setTime("2026-12-23T01:00:00Z");
    expect((await machine("POST", result("2026-12-22", 2))).statusCode).toBe(204);
    expect((await machine("POST", result("2026-12-22", 3))).statusCode).toBe(409);
    setTime("2026-12-24T01:00:00Z");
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

  it("cannot use revoked/mismatched keys or stale opt-in; disabled projects keep history", async () => {
    setTime("2026-12-23T01:01:00Z");
    vi.stubEnv("TT_DAILY_UNIQUE_VISITORS_PROJECT_IDS", `${projectId},typo`);
    expect((await machine("POST", result("2026-12-22", 10))).statusCode).toBe(401);
    expect((await request("GET", setting, "owner")).json().enabled).toBe(false);
    expect((await request("GET", `${root}?from=2026-12-22&to=2026-12-22`, "owner")).json().days[0].status).toBe("no_data");
    vi.stubEnv("TT_DAILY_UNIQUE_VISITORS_PROJECT_IDS", projectId);
    expect((await machine("GET", undefined, issueServerRequestCredential(projectId).token)).statusCode).toBe(401);
    await prisma.serverRequestSettings.update({ where: { project_id: projectId }, data: { token_digest: null } });
    expect((await machine("GET")).statusCode).toBe(401);
    expect((await request("GET", setting, "owner")).json().enabled).toBe(false);
    await prisma.serverRequestSettings.update({ where: { project_id: projectId }, data: { token_digest: keys[0].digest } });
    expect((await request("PUT", setting, "owner", { enabled: false })).json().enabled).toBe(false);
    expect((await machine("POST", result("2026-12-22", 10))).statusCode).toBe(403);
    expect((await request("GET", `${root}?from=2026-12-22&to=2026-12-22`, "owner")).json().days[0].status).toBe("available");
    expect((await request("PUT", setting, "owner", { enabled: true })).json().enabled).toBe(true);
    expect((await machine("GET")).json().firstEligibleDay).toBe("2026-12-24");
    expect((await machine("POST", result("2026-12-22", 10))).statusCode).toBe(403);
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
