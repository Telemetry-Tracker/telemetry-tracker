import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { OrgRole } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { pruneWebAnalytics } from "./jobs/web-analytics-retention.js";
import { prisma } from "./lib/db.js";
import { hashPassword } from "./lib/password.js";
import { oldestWebAnalyticsDay, shiftUtcDays, utcDay, utcDayString } from "./lib/web-analytics-config.js";

const runDb = process.env.RUN_DB_INTEGRATION_TESTS === "true";

describe.skipIf(!runDb)("Privacy-first web analytics HTTP and PostgreSQL", () => {
  const now = new Date();
  const today = utcDay(now);
  const date = utcDayString(today);
  const oldest = oldestWebAnalyticsDay(now);
  const projectId = randomUUID();
  const secondId = randomUUID();
  const orgId = randomUUID();
  const secondOrg = randomUUID();
  const path = `/api/v1/projects/${projectId}/web-analytics`;
  const collector = "/api/v1/web-analytics/collect";
  const ownerId = randomUUID();
  const viewerId = randomUUID();
  const editorId = randomUUID();
  const outsiderId = randomUUID();
  const approvedOrigin = "https://first.example.test";
  const route = { id: "guide", label: "Help articles", category: "Guides" };
  const settings = { enabled: true, allowedOrigins: [approvedOrigin], routes: [route, { id: "home", label: "Home", category: "Pages" }] };
  let app: FastifyInstance;
  const tokens: Record<string, string> = {};
  function auth(user: string) { return { authorization: `Bearer ${tokens[user]}` }; }
  function collect(body: unknown = { projectId, routeId: "guide" }, extra = {}, url = collector) {
    return app.inject({ method: "POST", url, headers: { origin: approvedOrigin, "content-type": "text/plain;charset=UTF-8", ...extra }, payload: typeof body === "string" ? body : JSON.stringify(body) });
  }
  function writeSettings(user: string, value: unknown, projectPath = path) {
    return app.inject({ method: "PUT", url: `${projectPath}/settings`, headers: auth(user), payload: value as Record<string, unknown> });
  }

  beforeAll(async () => {
    await prisma.organization.createMany({ data: [{ id: orgId, name: "Web analytics primary test org" }, { id: secondOrg, name: "Web analytics separate test org" }] });
    await prisma.project.createMany({ data: [
      { id: projectId, organization_id: orgId, name: "Test Primary", slug: "test-wa-primary" },
      { id: secondId, organization_id: secondOrg, name: "Test Separate", slug: "test-wa-separate" },
    ] });
    const users = [
      [ownerId, orgId, OrgRole.OWNER], [viewerId, orgId, OrgRole.VIEWER],
      [editorId, orgId, OrgRole.EDITOR], [outsiderId, secondOrg, OrgRole.OWNER],
    ] as const;
    const password = "privacy-feature-fixture-password";
    app = await createApp();
    for (const [user, organizationId, role] of users) {
      const email = `wa-${user}@test.local`;
      await prisma.user.create({ data: { id: user, email, password_hash: hashPassword(password), memberships: { create: { organization_id: organizationId, role } } } });
      const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password } });
      expect(login.statusCode).toBe(200);
      tokens[user] = login.json<{ sessionId: string }>().sessionId;
      expect(tokens[user]).toMatch(/^[a-f0-9-]{36}$/);
    }
  }, 30_000);

  afterAll(async () => {
    await app?.close();
    await prisma.organization.deleteMany({ where: { id: { in: [orgId, secondOrg] } } });
    await prisma.user.deleteMany({ where: { id: { in: [ownerId, viewerId, editorId, outsiderId] } } });
    await prisma.$disconnect();
  });

  it("starts disabled and permits only the active project owner's opt-in", async () => {
    const initial = await app.inject({ method: "GET", url: `${path}/settings`, headers: auth(ownerId) });
    expect(initial.statusCode).toBe(200);
    expect(initial.json()).toEqual({ enabled: false, allowedOrigins: [], routes: [], retentionDays: 90, canManageSettings: true });
    expect((await collect()).statusCode).toBe(403);
    expect((await app.inject({ method: "GET", url: path })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: path, headers: auth(outsiderId) })).statusCode).toBe(403);
    expect((await app.inject({ method: "GET", url: `${path}/settings`, headers: { ...auth(ownerId), "x-organization-id": secondOrg } })).statusCode).toBe(403);
    expect((await writeSettings(outsiderId, settings)).statusCode).toBe(403);
    expect((await writeSettings(editorId, settings)).statusCode).toBe(403);
    expect((await writeSettings(viewerId, settings)).statusCode).toBe(403);
    expect((await writeSettings(ownerId, { ...settings, allowedOrigins: ["https://site.example/path"] })).statusCode).toBe(400);
    const updated = await writeSettings(ownerId, settings);
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toEqual({ ...settings, retentionDays: 90, canManageSettings: true });
    const viewed = await app.inject({ method: "GET", url: `${path}/settings`, headers: auth(viewerId) });
    expect(viewed.json().canManageSettings).toBe(false);
  });

  it("drops query, raw URL, unknown dimensions, spoof-looking origins and credentialed requests", async () => {
    const first = { projectId, routeId: "guide" };
    for (const [body, headers, url, expected] of [
      [{ ...first, url: "https://private.example/path" }, {}, collector, 400],
      [{ ...first, routeId: "https://private.example/path" }, {}, collector, 400],
      [{ ...first, routeId: "not-configured" }, {}, collector, 403],
      [first, { origin: `${approvedOrigin}.wrong.test` }, collector, 403],
      [first, { origin: "null" }, collector, 403],
      [first, { cookie: "user=fixture" }, collector, 400],
      [first, { authorization: "Bearer fake-fixture-id" }, collector, 400],
      [first, {}, `${collector}?path=must-not-store`, 400],
      [{ ...first, projectId: secondId }, {}, collector, 403],
      ["{" + "1".repeat(512), {}, collector, 413],
      ["not-json", {}, collector, 400],
    ] as const) {
      const response = await collect(body, headers, url);
      expect(response.statusCode).toBe(expected);
      expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    }
    const preflight = await app.inject({ method: "OPTIONS", url: collector, headers: { origin: approvedOrigin, "access-control-request-method": "POST", "access-control-request-headers": "content-type" } });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers["access-control-allow-origin"]).toBeUndefined();
    expect(await prisma.webAnalyticsDaily.count({ where: { project_id: projectId } })).toBe(0);
  });

  it("counts concurrent anonymous browser requests atomically and returns scoped UTC aggregates", async () => {
    const responses = await Promise.all(Array.from({ length: 12 }, () => collect()));
    for (const submit of responses) {
      expect(submit.statusCode).toBe(204);
      expect(submit.body).toBe("");
      expect(submit.headers["access-control-allow-origin"]).toBe(approvedOrigin);
      expect(submit.headers["access-control-allow-credentials"]).toBeUndefined();
      expect(submit.headers["set-cookie"]).toBeUndefined();
    }
    const json = await collect({ projectId, routeId: "home" }, { "content-type": "application/json" });
    expect(json.statusCode).toBe(204);
    const result = await app.inject({ method: "GET", url: `${path}?from=${date}&to=${date}`, headers: auth(viewerId) });
    expect(result.statusCode).toBe(200);
    expect(result.headers["cache-control"]).toBe("private, no-store");
    expect(result.json()).toEqual({ from: date, to: date, retentionDays: 90, totalPageviews: 13, days: [{ date, pageviews: 13 }], routes: [{ ...route, pageviews: 12 }, { ...settings.routes[1], pageviews: 1 }] });
    expect(await prisma.event.count({ where: { project_id: projectId } })).toBe(0);
    expect(await prisma.session.count({ where: { project_id: projectId } })).toBe(0);
    expect((await prisma.webAnalyticsDaily.findMany({ where: { project_id: projectId } })).map((row) => Object.keys(row).sort())).toEqual(Array(2).fill(["day", "pageviews", "project_id", "route_id"]));
    expect((await app.inject({ method: "GET", url: `${path}?from=2020-01-01`, headers: auth(viewerId) })).statusCode).toBe(400);

    const secondPath = `/api/v1/projects/${secondId}/web-analytics`;
    expect((await writeSettings(outsiderId, settings, secondPath)).statusCode).toBe(200);
    expect((await collect({ projectId: secondId, routeId: "guide" })).statusCode).toBe(204);
    expect((await app.inject({ method: "GET", url: `${secondPath}?from=${date}&to=${date}`, headers: auth(outsiderId) })).json().totalPageviews).toBe(1);
    expect((await app.inject({ method: "GET", url: secondPath, headers: auth(ownerId) })).statusCode).toBe(403);
  });

  it("stops collection immediately when opted out and prunes past the exact UTC cutoff", async () => {
    expect((await writeSettings(ownerId, { ...settings, enabled: false })).statusCode).toBe(200);
    expect((await collect()).statusCode).toBe(403);
    const expired = shiftUtcDays(oldest, -1);
    await prisma.webAnalyticsDaily.createMany({ data: [
      { project_id: projectId, day: expired, route_id: "old", pageviews: 999n },
      { project_id: projectId, day: oldest, route_id: "old", pageviews: 3n },
    ] });
    const getRange = () => app.inject({ method: "GET", url: `${path}?from=${utcDayString(oldest)}`, headers: auth(ownerId) });
    expect((await getRange()).json().totalPageviews).toBe(16);
    expect(await pruneWebAnalytics(prisma, { dryRun: true, now })).toBe(1);
    expect(await pruneWebAnalytics(prisma, { now })).toBe(1);
    expect((await getRange()).json().totalPageviews).toBe(16);

    await prisma.organization.update({ where: { id: secondOrg }, data: { deleted_at: new Date() } });
    expect((await collect({ projectId: secondId, routeId: "guide" })).statusCode).toBe(403);
    expect((await app.inject({ method: "GET", url: `/api/v1/projects/${secondId}/web-analytics`, headers: auth(outsiderId) })).statusCode).toBe(403);
  });
});
