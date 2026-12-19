import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { pruneAnalyticsScope } from "./jobs/analytics-scope-retention.js";
import { analyticsMappingInput, splitAnalyticsScopeQuery } from "./lib/analytics-source-scope.js";
import { prisma } from "./lib/db.js";
import { shiftUtcHours, utcHour, utcHourString } from "./lib/hourly-analytics.js";
import { hashPassword } from "./lib/password.js";
import { issueServerRequestCredential } from "./lib/server-request-counts.js";
import { SERVER_REQUEST_COUNTS_BATCH_PATH, shiftUtcDays, utcDay, utcDayString } from "./lib/web-analytics-config.js";

const one = "https://scope-one.example.test", two = "https://scope-two.example.test";
const other = "https://scope-not-mapped.example.test";
const routes = ["home", "guide"].map(id => ({ id, label: id, category: "Public" }));
const browser = [
  { origin: one, app: "Tacko Tools", environment: "production" },
  { origin: two, app: "Other App", environment: "preview" },
];
const server = [{ routeId: "home", app: "Tacko Tools", environment: "production" }];

it("accepts only explicit typed scopes and exact owner-controlled source keys", () => {
  expect(splitAnalyticsScopeQuery({ app: "Tacko Tools", environment: "production", from: "2026-12-19" }))
    .toEqual({ scope: { app: "Tacko Tools", environment: "production" }, unscoped: { from: "2026-12-19" } });
  for (const bad of [{ app: "" }, { environment: "" }, { app: " tacko" }, { app: ["one", "two"] }, { environment: "https://example.test" }]) {
    expect(splitAnalyticsScopeQuery(bad)).toBeNull();
  }
  expect(analyticsMappingInput.safeParse({ browser, server }).success).toBe(true);
  expect(analyticsMappingInput.safeParse({ browser: [browser[0], browser[0]], server }).success).toBe(false);
  expect(analyticsMappingInput.safeParse({ browser: [{ ...browser[0], origin: one + "/not-origin" }], server }).success).toBe(false);
});

describe.skipIf(process.env.RUN_DB_INTEGRATION_TESTS !== "true")("project-scoped analytics attribution through PostgreSQL", () => {
  const projectId = randomUUID(), foreignProject = randomUUID(), organization = randomUUID(), foreignOrg = randomUUID();
  const ids = { owner: randomUUID(), viewer: randomUUID(), foreign: randomUUID() };
  const roles = { owner: "OWNER", viewer: "VIEWER", foreign: "OWNER" } as const;
  const keys = issueServerRequestCredential(projectId);
  let app: FastifyInstance;
  const headers: Partial<Record<keyof typeof ids, { authorization: string }>> = {};
  const root = `/api/v1/projects/${projectId}`, b = root + "/web-analytics", s = root + "/server-request-counts";
  const ownerMaps = b + "/scope-settings";
  const authRequest = (url: string, who: keyof typeof ids = "owner", payload?: object) =>
    app.inject({ method: payload ? "PUT" : "GET", url, headers: headers[who], ...(payload ? { payload } : {}) });
  const browse = (origin: string, additions = {}) => app.inject({ method: "POST", url: "/api/v1/web-analytics/collect",
    headers: { origin, "content-type": "text/plain;charset=UTF-8" }, payload: JSON.stringify({ projectId, routeId: "home", ...additions }) });
  const publish = (payload: object) => app.inject({ method: "POST", url: SERVER_REQUEST_COUNTS_BATCH_PATH,
    headers: { authorization: `Bearer ${keys.token}`, "content-type": "application/json" }, payload });
  let measurement: Date;
  let receivedHour: Date;

  beforeAll(async () => {
    vi.stubEnv("TT_SERVER_REQUEST_COUNTS_ENABLED", "true");
    vi.stubEnv("TT_HOURLY_ANALYTICS_PROJECT_IDS", projectId);
    await prisma.organization.createMany({ data: [{ id: organization, name: "Synthetic Analytics" }, { id: foreignOrg, name: "Foreign Analytics" }] });
    await prisma.project.createMany({ data: [{ id: projectId, name: "Synthetic", slug: "scope-fixture", organization_id: organization },
      { id: foreignProject, name: "Foreign", slug: "foreign-scope", organization_id: foreignOrg }] });
    await prisma.webAnalyticsSettings.create({ data: { project_id: projectId, enabled: true, routes, allowed_origins: [one, two, other] } });
    await prisma.serverRequestSettings.create({ data: { project_id: projectId, enabled: true, routes, token_digest: keys.digest } });
    app = await createApp();
    for (const who of Object.keys(ids) as Array<keyof typeof ids>) {
      const email = `scope-${ids[who]}@example.test`, password = "test-analytics-scope-auth";
      await prisma.user.create({ data: { id: ids[who], email, password_hash: hashPassword(password),
        memberships: { create: { organization_id: who === "foreign" ? foreignOrg : organization, role: roles[who] } } } });
      const response = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password } });
      expect(response.statusCode).toBe(200);
      headers[who] = { authorization: `Bearer ${response.json().sessionId}` };
    }
  }, 30_000);

  afterAll(async () => {
    vi.useRealTimers(); vi.unstubAllEnvs();
    await app?.close();
    await prisma.organization.deleteMany({ where: { id: { in: [organization, foreignOrg] } } });
    await prisma.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
    await prisma.$disconnect();
  });

  it("only lets owners map existing project sources and never retroactively tags earlier browser counts", async () => {
    expect((await browse(one)).statusCode).toBe(204);
    expect((await authRequest(ownerMaps, "viewer")).statusCode).toBe(403);
    expect((await authRequest(ownerMaps, "viewer", { browser, server })).statusCode).toBe(403);
    expect((await authRequest(ownerMaps, "foreign", { browser, server })).statusCode).toBe(403);
    expect((await authRequest(b + "/scope-options", "foreign")).statusCode).toBe(403);
    expect((await authRequest(b + "?app=Tacko", "foreign")).statusCode).toBe(403);
    expect((await authRequest(`/api/v1/projects/${foreignProject}/web-analytics?app=Tacko`, "owner")).statusCode).toBe(403);
    expect((await authRequest(ownerMaps, "owner", { browser: [{ ...browser[0], origin: "https://unknown.example.test" }], server })).statusCode).toBe(400);
    expect((await authRequest(ownerMaps, "owner", { browser, server: [{ ...server[0], routeId: "unknown" }] })).statusCode).toBe(400);
    expect((await authRequest(ownerMaps, "owner", { browser, server })).json()).toEqual({ browser, server });
    const first = await prisma.analyticsScopeMapping.findFirstOrThrow({ where: { project_id: projectId }, select: { starts_at: true } });
    expect((await authRequest(ownerMaps, "owner", { browser, server })).statusCode).toBe(200);
    expect((await prisma.analyticsScopeMapping.findFirstOrThrow({ where: { project_id: projectId }, select: { starts_at: true } })).starts_at).toEqual(first.starts_at);
    expect((await authRequest(b + "/scope-options", "viewer")).json()).toEqual({
      browser: [{ app: "Other App", environment: "preview" }, { app: "Tacko Tools", environment: "production" }],
      server: [{ app: "Tacko Tools", environment: "production" }],
    });

    receivedHour = shiftUtcHours(utcHour(new Date()), 1);
    measurement = new Date(receivedHour.getTime() + 1_000);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(measurement);
    expect((await browse(one, { app: "Other App", environment: "preview" })).statusCode).toBe(400);
    expect((await browse(one)).statusCode).toBe(204);
    expect((await browse(two)).statusCode).toBe(204);
    expect((await browse(other)).statusCode).toBe(204);
    const day = utcDayString(measurement), prev = utcDayString(shiftUtcDays(utcDay(measurement), -1));
    const query = `?from=${prev}&to=${day}`;
    expect((await authRequest(b + query + "&app=Tacko%20Tools&environment=production", "viewer")).json()).toMatchObject({
      totalPageviews: 1, scope: { configured: true, observed: true, app: "Tacko Tools", environment: "production" },
      days: [{ date: prev, pageviews: null }, { date: day, pageviews: 1 }],
      routes: [{ id: "home", pageviews: 1 }],
    });
    expect((await authRequest(b + query + "&environment=preview")).json().totalPageviews).toBe(1);
    expect((await authRequest(b + query + "&app=Tacko%20Tools&environment=preview")).json()).toMatchObject({
      totalPageviews: null, scope: { configured: false, observed: false }, routes: [],
    });
    expect((await authRequest(b + query + "&app=")).statusCode).toBe(400);
    expect((await authRequest(b + query + "&app=Tacko&app=Other")).statusCode).toBe(400);
    expect((await authRequest(b + query)).json().totalPageviews).toBe(4);
  });

  it("only maps authenticated server routes after mapping, retains project counts, and keeps hourly sources separate", async () => {
    const day = utcDayString(measurement), prior = shiftUtcHours(receivedHour, -1);
    const counts = [{ routeId: "home", count: 13 }, { routeId: "guide", count: 21 }];
    const batch = { day, batchId: randomUUID(), hour: utcHourString(receivedHour), counts };
    // A prior-hour delivery (even if it arrived now) predates the new mapping.
    expect((await publish({ day: utcDayString(prior), batchId: randomUUID(), hour: utcHourString(prior), counts })).statusCode).toBe(204);
    expect((await publish({ ...batch, app: "Other App" })).statusCode).toBe(400);
    expect((await publish(batch)).statusCode).toBe(204);
    expect((await publish(batch)).statusCode).toBe(204);
    const dateQuery = `?from=${utcDayString(prior)}&to=${day}`;
    expect((await authRequest(s + "/report" + dateQuery + "&app=Tacko%20Tools")).json()).toMatchObject({
      totals: { documentRequests: 13 }, routes: [{ id: "home", documentRequests: 13 }],
    });
    expect((await authRequest(s + "/report" + dateQuery)).json().totals.documentRequests).toBe(68);
    vi.setSystemTime(shiftUtcHours(measurement, 1));
    const p = (await authRequest(b + "/hourly?app=Tacko%20Tools")).json();
    const q = (await authRequest(s + "/hourly?environment=production")).json();
    expect(p).toMatchObject({ total: 1, observedHours: 1, scope: { configured: true, observed: true } });
    expect(q).toMatchObject({ total: 13, observedHours: 1, scope: { configured: true, observed: true } });
    expect(q.points.at(-1)).toMatchObject({ hour: utcHourString(receivedHour), count: 13, partial: true });
    expect(q.points.at(-2).count).toBeNull();
  });

  it("bounds retention without changing original daily/hourly aggregates", async () => {
    const prior = shiftUtcDays(utcDay(measurement), -89);
    const gone = shiftUtcDays(prior, -1), lastHour = shiftUtcHours(utcHour(measurement), -72);
    const data = { project_id: projectId, source: "browser", app: "Tacko Tools", environment: "production", route_id: "home", count: 1n };
    await prisma.analyticsScopeBucket.createMany({ data: [
      { ...data, unit: "day", bucket: prior }, { ...data, unit: "day", bucket: gone },
      { ...data, unit: "hour", bucket: lastHour }, { ...data, unit: "hour", bucket: shiftUtcHours(lastHour, -1) },
    ] });
    const now = utcHour(measurement);
    expect(await pruneAnalyticsScope(prisma, { now, dryRun: true })).toEqual({ daily: 1, hourly: 1 });
    expect(await pruneAnalyticsScope(prisma, { now })).toEqual({ daily: 1, hourly: 1 });
    expect(await prisma.webAnalyticsDaily.count({ where: { project_id: projectId } })).toBeGreaterThan(0);
    expect(await prisma.serverRequestDaily.count({ where: { project_id: projectId } })).toBeGreaterThan(0);
  });
  it("keeps retained tagged App/Env options after rename/removal without listing untagged, expired or foreign data", async () => {
    const day = utcDay(measurement);
    await prisma.analyticsScopeBucket.createMany({ data: [
      { project_id: projectId, source: "browser", unit: "day", bucket: shiftUtcDays(day, -90),
        app: "Expired App", environment: "old", route_id: "home", count: 1n },
      { project_id: foreignProject, source: "server", unit: "day", bucket: day,
        app: "Foreign App", environment: "production", route_id: "home", count: 1n },
    ] });
    expect((await authRequest(ownerMaps, "owner", {
      browser: [{ ...browser[0], app: "New App" }], server: [],
    })).statusCode).toBe(200);
    expect((await authRequest(b + "/scope-options", "viewer")).json()).toEqual({
      browser: [
        { app: "New App", environment: "production" },
        { app: "Other App", environment: "preview" },
        { app: "Tacko Tools", environment: "production" },
      ],
      server: [{ app: "Tacko Tools", environment: "production" }],
    });
    const date = utcDayString(day), range = `?from=${date}&to=${date}&app=Tacko%20Tools`;
    expect((await authRequest(b + range, "viewer")).json()).toMatchObject({
      scope: { configured: false, observed: true }, totalPageviews: 1,
    });
    expect((await authRequest(s + "/report" + range, "viewer")).json()).toMatchObject({
      scope: { configured: false, observed: true }, totals: { documentRequests: 13 },
    });
    expect((await authRequest(b + "/scope-options", "foreign")).statusCode).toBe(403);
  });

});
