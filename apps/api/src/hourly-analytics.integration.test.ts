import { createHash, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { pruneHourlyAnalytics } from "./jobs/hourly-analytics-retention.js";
import { prisma } from "./lib/db.js";
import { completedHourlyReport, projectEligibleForHourlyAnalytics } from "./lib/hourly-analytics.js";
import { hashPassword } from "./lib/password.js";
import { issueServerRequestCredential, parseServerRequestBatch } from "./lib/server-request-counts.js";
import { SERVER_REQUEST_COUNTS_BATCH_PATH } from "./lib/web-analytics-config.js";

const projectId = randomUUID();
const otherId = randomUUID();
const day = "2026-12-19";
const batch = { day, counts: [{ routeId: "home", count: 7 }], batchId: randomUUID() };

it("keeps the previous no-hour digest and enforces exact UTC hour, date and future admission", () => {
  const now = new Date(`${day}T19:31:00Z`);
  expect(parseServerRequestBatch(batch, now)?.digest).toBe(createHash("sha256").update(JSON.stringify([day, batch.counts])).digest("hex"));
  for (const hour of [`${day}T20:00:00Z`, `${day}T19:15:00Z`, `${day}T19:00:00.000Z`, `${day}T19:00:00+00:00`,
    "2026-12-18T19:00:00Z", `${day}T24:00:00Z`, null]) {
    expect(parseServerRequestBatch({ ...batch, hour }, now)).toBeNull();
  }
  expect(parseServerRequestBatch({ ...batch, hour: `${day}T19:00:00Z` }, now)?.digest).not.toBe(parseServerRequestBatch(batch, now)?.digest);
  for (const raw of ["", "all", projectId.toUpperCase(), `${projectId},invalid`, `${projectId},${projectId}`]) {
    expect(projectEligibleForHourlyAnalytics(projectId, raw)).toBe(false);
  }
  expect(projectEligibleForHourlyAnalytics(projectId, `${projectId},${otherId}`)).toBe(true);
});

it("uses 24 completed UTC hours, exposes observed partial counts and leaves gaps null", () => {
  const now = new Date("2026-12-20T01:58:00Z");
  const baseline = new Date("2026-12-19T23:00:00Z");
  const report = completedHourlyReport(now, true, [
    { hour: new Date("2026-12-19T22:00:00Z"), count: 9n },
    { hour: new Date("2026-12-19T23:00:00Z"), count: 4n },
    { hour: new Date("2026-12-20T01:00:00Z"), count: 8n },
  ], baseline);
  expect(report).toMatchObject({ from: "2026-12-19T01:00:00Z", toExclusive: "2026-12-20T01:00:00Z",
    availableFrom: "2026-12-19T23:00:00Z", observedHours: 2, total: 13 });
  expect(report.points).toHaveLength(24);
  expect(report.points.slice(-3)).toEqual([
    { hour: "2026-12-19T22:00:00Z", count: 9, partial: true },
    { hour: "2026-12-19T23:00:00Z", count: 4 },
    { hour: "2026-12-20T00:00:00Z", count: null },
  ]);
  const absentCoverage = completedHourlyReport(now, true, [{ hour: new Date("2026-12-19T23:00:00Z"), count: 4n }], null);
  expect(absentCoverage).toMatchObject({ availableFrom: null, observedHours: 1, total: 4 });
  expect(absentCoverage.points.at(-2)).toEqual({ hour: "2026-12-19T23:00:00Z", count: 4, partial: true });
  expect(completedHourlyReport(now, false, [{ hour: new Date("2026-12-19T23:00:00Z"), count: 4n }], baseline).total).toBeNull();
});

describe.skipIf(process.env.RUN_DB_INTEGRATION_TESTS !== "true")("hourly analytics through real HTTP and PostgreSQL", () => {
  let app: FastifyInstance;
  const orgId = randomUUID(), externalOrg = randomUUID(), userId = randomUUID();
  const clientOrigin = "https://hourly-fixture.test";
  const routes = [{ id: "home", label: "Home", category: "Pages" }];
  const serverKey = issueServerRequestCredential(projectId);
  let auth: { authorization: string };
  const path = (kind: "web-analytics" | "server-request-counts", id = projectId) => `/api/v1/projects/${id}/${kind}/hourly`;
  const report = (url: string, headers = auth) => app.inject({ method: "GET", url, headers });
  const ingest = (id = projectId) => app.inject({ method: "POST", url: "/api/v1/web-analytics/collect",
    headers: { origin: clientOrigin, "content-type": "text/plain;charset=UTF-8" }, payload: JSON.stringify({ projectId: id, routeId: "home" }) });
  const server = (value: object) => app.inject({ method: "POST", url: SERVER_REQUEST_COUNTS_BATCH_PATH,
    headers: { authorization: `Bearer ${serverKey.token}`, "content-type": "application/json" }, payload: value });

  beforeAll(async () => {
    vi.stubEnv("TT_SERVER_REQUEST_COUNTS_ENABLED", "true");
    vi.stubEnv("TT_SERVER_REQUEST_COUNTS_ALLOWED_PROJECT_IDS", projectId);
    vi.stubEnv("TT_HOURLY_ANALYTICS_PROJECT_IDS", "");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${day}T19:20:00Z`));
    await prisma.organization.createMany({ data: [{ id: orgId, name: "Synthetic Analytics" }, { id: externalOrg, name: "Foreign Analytics" }] });
    await prisma.project.createMany({ data: [{ id: projectId, name: "Synthetic", slug: "test-hourly", organization_id: orgId },
      { id: otherId, name: "Foreign", slug: "foreign-hourly", organization_id: externalOrg }] });
    for (const id of [projectId, otherId]) {
      await prisma.webAnalyticsSettings.create({ data: { project_id: id, enabled: true, routes, allowed_origins: [clientOrigin] } });
    }
    await prisma.serverRequestSettings.create({ data: { project_id: projectId, enabled: true, routes, token_digest: serverKey.digest } });
    const email = `hourly-${userId}@example.test`, password = "test-hourly-auth";
    await prisma.user.create({ data: { id: userId, email, password_hash: hashPassword(password),
      memberships: { create: { organization_id: orgId, role: "VIEWER" } } } });
    app = await createApp();
    const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password } });
    expect(res.statusCode).toBe(200);
    auth = { authorization: `Bearer ${res.json().sessionId}` };
  }, 30_000);

  afterAll(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await app?.close();
    await prisma.organization.deleteMany({ where: { id: { in: [orgId, externalOrg] } } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it("preserves both daily modes, includes observed partial first hour but not current hour, respects scope and dedupes", async () => {
    expect((await report(path("web-analytics"), {} as typeof auth)).statusCode).toBe(401);
    expect((await report(path("web-analytics", otherId))).statusCode).toBe(403);
    expect((await report(path("server-request-counts", otherId))).statusCode).toBe(403);
    expect((await ingest()).statusCode).toBe(204);
    expect((await server(batch)).statusCode).toBe(204);
    expect((await report(path("web-analytics"))).json()).toMatchObject({ enabled: false, availableFrom: null, total: null });
    expect(await prisma.webAnalyticsHourly.count({ where: { project_id: projectId } })).toBe(0);
    vi.stubEnv("TT_HOURLY_ANALYTICS_PROJECT_IDS", projectId);
    expect((await report(path("web-analytics"))).json()).toMatchObject({ enabled: true, availableFrom: null, total: null });
    expect((await server(batch)).statusCode).toBe(204); // legacy receipt from before opt-in
    expect((await ingest()).statusCode).toBe(204); // partial 19:00
    expect((await ingest(otherId)).statusCode).toBe(204); // foreign project still counts daily only
    const first = { ...batch, batchId: randomUUID(), hour: `${day}T19:00:00Z` };
    expect((await server(first)).statusCode).toBe(204); // partial 19:00
    vi.setSystemTime(new Date(`${day}T20:10:00Z`));
    expect((await ingest()).statusCode).toBe(204);
    const second = { ...first, batchId: randomUUID(), hour: `${day}T20:00:00Z` };
    expect((await server(second)).statusCode).toBe(204);
    expect((await server(second)).statusCode).toBe(204);
    expect((await server({ ...second, hour: first.hour })).statusCode).toBe(409);
    expect((await report(path("server-request-counts"))).json()).toMatchObject({ availableFrom: `${day}T20:00:00Z`, total: 7 });
    vi.setSystemTime(new Date(`${day}T21:15:00Z`));
    const browser = await report(path("web-analytics"));
    expect(browser.headers["cache-control"]).toContain("no-store");
    expect(browser.json()).toMatchObject({ enabled: true, availableFrom: `${day}T20:00:00Z`, observedHours: 2, total: 2 });
    expect(browser.json().points.at(-2)).toEqual({ hour: `${day}T19:00:00Z`, count: 1, partial: true });
    expect((await report(path("server-request-counts"))).json()).toMatchObject({ availableFrom: `${day}T20:00:00Z`, observedHours: 2, total: 14 });
    expect(await prisma.webAnalyticsHourly.count({ where: { project_id: otherId } })).toBe(0);
    expect((await prisma.webAnalyticsDaily.aggregate({ where: { project_id: projectId }, _sum: { pageviews: true } }))._sum.pageviews).toBe(3n);
    expect((await prisma.serverRequestDaily.aggregate({ where: { project_id: projectId }, _sum: { document_requests: true } }))._sum.document_requests).toBe(21n);
  });

  it("rolls back the daily increments and server receipt when hourly insertion fails", async () => {
    const event = { ...batch, batchId: randomUUID(), hour: `${day}T21:00:00Z` };
    await prisma.$executeRawUnsafe(`ALTER TABLE "WebAnalyticsHourly" ADD CONSTRAINT hourly_rollback_web CHECK (project_id <> '${projectId}') NOT VALID`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "ServerRequestHourly" ADD CONSTRAINT hourly_rollback_server CHECK (project_id <> '${projectId}') NOT VALID`);
    try {
      expect((await ingest()).statusCode).toBe(503);
      expect((await server(event)).statusCode).toBe(503);
      expect((await prisma.webAnalyticsDaily.aggregate({ where: { project_id: projectId }, _sum: { pageviews: true } }))._sum.pageviews).toBe(3n);
      expect((await prisma.serverRequestDaily.aggregate({ where: { project_id: projectId }, _sum: { document_requests: true } }))._sum.document_requests).toBe(21n);
      expect(await prisma.serverRequestBatchReceipt.count({ where: { project_id: projectId, flush_id: event.batchId } })).toBe(0);
    } finally {
      await prisma.$executeRaw`ALTER TABLE "WebAnalyticsHourly" DROP CONSTRAINT hourly_rollback_web`;
      await prisma.$executeRaw`ALTER TABLE "ServerRequestHourly" DROP CONSTRAINT hourly_rollback_server`;
    }
  });

  it("prunes hours before the 72h boundary separately without touching daily or first coverage", async () => {
    const now = new Date(`${day}T21:00:00Z`);
    const at = new Date("2026-12-16T21:00:00Z"), older = new Date("2026-12-16T20:00:00Z");
    for (const hour of [at, older]) {
      await prisma.webAnalyticsHourly.create({ data: { project_id: projectId, route_id: "home", hour, pageviews: 1n } });
      await prisma.serverRequestHourly.create({ data: { project_id: projectId, route_id: "home", hour, document_requests: 1n } });
    }
    expect(await pruneHourlyAnalytics(prisma, { now, dryRun: true })).toEqual({ browser: 1, server: 1 });
    expect(await pruneHourlyAnalytics(prisma, { now })).toEqual({ browser: 1, server: 1 });
    expect(await prisma.webAnalyticsHourly.count({ where: { project_id: projectId, hour: at } })).toBe(1);
    expect(await prisma.serverRequestHourly.count({ where: { project_id: projectId, hour: at } })).toBe(1);
    expect(await prisma.hourlyAnalyticsCoverage.count({ where: { project_id: projectId } })).toBe(2);
    expect(await prisma.webAnalyticsDaily.count({ where: { project_id: projectId } })).toBe(1);
    expect(await prisma.serverRequestDaily.count({ where: { project_id: projectId } })).toBe(1);
  });
  it("uses the first stored server hour despite delayed receipt, out-of-order batches and prior bad coverage", async () => {
    await prisma.serverRequestHourly.deleteMany({ where: { project_id: projectId } });
    await prisma.hourlyAnalyticsCoverage.deleteMany({ where: { project_id: projectId, source: "server" } });
    vi.setSystemTime(new Date(`${day}T22:15:00Z`));
    const sentAt21 = { ...batch, batchId: randomUUID(), hour: `${day}T21:00:00Z` };
    expect((await server(sentAt21)).statusCode).toBe(204);
    const serverPath = path("server-request-counts");
    let payload = (await report(serverPath)).json();
    expect(payload).toMatchObject({ availableFrom: `${day}T22:00:00Z`, observedHours: 1, total: 7 });
    expect(payload.points.at(-1)).toEqual({ hour: `${day}T21:00:00Z`, count: 7, partial: true });
    await prisma.hourlyAnalyticsCoverage.update({
      where: { project_id_source: { project_id: projectId, source: "server" } },
      data: { first_full_hour: new Date(`${day}T23:00:00Z`) }, // deployed arrival-time bug
    });
    expect((await server({ ...batch, batchId: randomUUID(), hour: `${day}T22:00:00Z` })).statusCode).toBe(204);
    expect((await report(serverPath)).json().availableFrom).toBe(`${day}T22:00:00Z`);
    expect((await server({ ...batch, batchId: randomUUID(), hour: `${day}T20:00:00Z` })).statusCode).toBe(204);
    payload = (await report(serverPath)).json();
    expect(payload).toMatchObject({ availableFrom: `${day}T21:00:00Z`, observedHours: 2, total: 14 });
    expect(payload.points.slice(-2)).toEqual([
      { hour: `${day}T20:00:00Z`, count: 7, partial: true },
      { hour: `${day}T21:00:00Z`, count: 7 },
    ]);
  });

});
