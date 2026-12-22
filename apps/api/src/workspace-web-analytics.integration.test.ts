import { randomUUID } from "node:crypto";
import { OrgRole } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { prisma } from "./lib/db.js";
import { hashPassword } from "./lib/password.js";
import { shiftUtcDays, utcDay, utcDayString } from "./lib/web-analytics-config.js";

describe.skipIf(process.env.RUN_DB_INTEGRATION_TESTS !== "true")("Workspace Web Analytics", () => {
  const org = randomUUID(), otherOrg = randomUUID(), archivedOrg = randomUUID();
  const a = randomUUID(), b = randomUUID(), archived = randomUUID(), foreign = randomUUID();
  const viewer = randomUUID(), outsider = randomUUID();
  const today = utcDay(new Date()), previous = shiftUtcDays(today, -1), before = shiftUtcDays(today, -2);
  const scope = `from=${utcDayString(previous)}&to=${utcDayString(today)}`;
  const endpoint = (id = org) => `/api/v1/organizations/${id}/web-analytics?${scope}`;
  const tokens: Record<string, string> = {};
  let app: FastifyInstance;
  const get = (url = endpoint(), user?: string, headers = {}) => app.inject({ method: "GET", url,
    headers: { ...(user ? { authorization: `Bearer ${tokens[user]}` } : {}), ...headers } });
  beforeAll(async () => {
    await prisma.organization.createMany({ data: [
      { id: org, name: "Report org" }, { id: otherOrg, name: "Other org" },
      { id: archivedOrg, name: "Archived org", deleted_at: today },
    ] });
    await prisma.project.createMany({ data: [
      { id: a, organization_id: org, name: "First project", slug: "first" },
      { id: b, organization_id: org, name: "Second project", slug: "second" },
      { id: archived, organization_id: org, name: "Archived project", slug: "archived", deleted_at: today },
      { id: foreign, organization_id: otherOrg, name: "Foreign project", slug: "foreign" },
    ] });
    const path = (label: string) => [{ id: "home", label, category: "Public" }];
    await prisma.webAnalyticsSettings.createMany({ data: [
      { project_id: a, enabled: true, routes: path("First home"), allowed_origins: ["https://not-returned.invalid"] },
      { project_id: b, enabled: false, routes: path("Second home") },
    ] });
    await prisma.serverRequestSettings.createMany({ data: [
      { project_id: a, enabled: true, routes: path("First home"), token_digest: "ab".repeat(32) },
      { project_id: b, enabled: true, routes: path("Second home") },
    ] });
    const web = (project_id: string, day: Date, pageviews: bigint, route_id = "home") => ({ project_id, day, pageviews, route_id });
    const data = (project_id: string, day: Date, document_requests: bigint, route_id = "home") => ({ project_id, day, document_requests, route_id });
    await prisma.webAnalyticsDaily.createMany({ data:[
      web(a, today, 3n), web(b, today, 7n), web(a, before, 1000n), web(archived, today, 1000n), web(foreign, today, 1000n),
    ] });
    await prisma.serverRequestDaily.createMany({ data:[
      data(a, today, 12n), data(b, previous, 41n), data(archived, today, 2000n), data(foreign, today, 2000n),
      ...Array.from({ length: 28 }, (_, i) => data(a, today, 1n, `route-${i}`)),
    ] });
    app = await createApp();
    const password = "test-workspace-analytics-report";
    for (const [id, organization_id] of [[viewer, org], [outsider, otherOrg]]) {
      const email = `workspace-analytics-${id}@test.invalid`;
      await prisma.user.create({ data:{ id, email, password_hash: hashPassword(password),
        memberships:{ create:{ organization_id, role: OrgRole.VIEWER } } } });
      const login = await app.inject({ method:"POST", url:"/api/auth/login", payload:{ email, password } });
      expect(login.statusCode).toBe(200);
      tokens[id] = login.json<{ sessionId: string }>().sessionId;
    }
  }, 30_000);
  afterAll(async () => {
    await app?.close();
    await prisma.organization.deleteMany({ where: { id: { in: [org, otherOrg, archivedOrg] } } });
    await prisma.user.deleteMany({ where: { id: { in: [viewer, outsider] } } });
    await prisma.$disconnect();
  });

  it("isolates current workspace viewers and rejects unauthenticated, foreign and mismatched scope", async () => {
    expect((await get()).statusCode).toBe(401);
    expect((await get(endpoint(), outsider)).statusCode).toBe(403);
    expect((await get(endpoint(otherOrg), viewer)).statusCode).toBe(403);
    expect((await get(endpoint(archivedOrg), viewer)).statusCode).toBe(403);
    expect((await get(endpoint(), viewer, { "x-organization-id": otherOrg })).statusCode).toBe(403);
    expect((await get(endpoint("not-an-org"), viewer)).statusCode).toBe(400);
    expect((await get(endpoint() + "&projectId=" + foreign, viewer)).statusCode).toBe(400);
  });

  it("returns separate totals, coherent daily series, and project-attributed bounded ranks with no sensitive settings", async () => {
    const res = await get(endpoint(), viewer);
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toContain("no-store");
    const report = res.json();
    expect(report).toMatchObject({
      projectCount: 2, retentionDays: 90,
      browser: { enabledProjects: 1, totalPageviews: 10,
        days: [{ date: utcDayString(previous), pageviews: 0 }, { date: utcDayString(today), pageviews: 10 }] },
      server: { enabledProjects: 2, totals: { documentRequests: 81 },
        daily: [{ day: utcDayString(previous), documentRequests: 41 }, { day: utcDayString(today), documentRequests: 40 }] },
    });
    expect(report.browser.routes).toEqual([
      { projectId: b, projectName: "Second project", id: "home", label: "Second home", category: "Public", pageviews: 7 },
      { projectId: a, projectName: "First project", id: "home", label: "First home", category: "Public", pageviews: 3 },
    ]);
    expect(report.server.routes).toHaveLength(25);
    expect(report.server.routes[0]).toMatchObject({ projectId:b, id:"home", documentRequests:41 });
    expect(report.server.routes[1]).toMatchObject({ projectId:a, id:"home", documentRequests:12 });
    expect(res.body).not.toContain("ab".repeat(32));
    expect(res.body).not.toContain("not-returned.invalid");
    expect(res.body).not.toContain("Archived project");
    expect(res.body).not.toContain("Foreign project");
  });
});
