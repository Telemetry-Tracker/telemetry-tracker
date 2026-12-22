import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { prisma } from "./lib/db.js";
import { hashPassword } from "./lib/password.js";

// Dedicated, disposable DB because this suite exercises export size limits.
describe.skipIf(process.env.RUN_EVENTS_EXPORT_DB_TESTS !== "true")(
  "authenticated raw event export through PostgreSQL",
  () => {
    const orgs = [randomUUID(), randomUUID()];
    const projects = [randomUUID(), randomUUID()];
    const email = `export-${orgs[0]}@example.test`;
    const password = "test-events-export-password";
    const timestamp = new Date("2026-12-01T10:00:00.001Z");
    const filters = new URLSearchParams({
      app: "demo & café", environment: "qa", from: "2026-12-01", to: "2026-12-01",
      name: '=Formula, "quoted"', platform: "web", release: "1.2.3",
      propertiesContains: "needle", q: "čaj", page: "99", pageSize: "1",
    });
    let app: FastifyInstance | undefined;
    let token: string;
    let dedicatedDatabaseVerified = false;
    const event = {
      project_id: projects[0]!, name: '=Formula, "quoted"', app: "demo & café",
      environment: "qa", platform: "web", release: "1.2.3", created_at: timestamp,
      properties: { note: 'čaj, "needle"', nested: [1, null], multiline: "a\nb" },
    };
    const exportEvents = (format: string, search: URLSearchParams, project = projects[0]!, authorized = true) => {
      const query = new URLSearchParams(search);
      query.set("format", format);
      return app!.inject({
        method: "GET", url: "/api/events/export?" + query,
        headers: { "x-project-id": project, ...(authorized ? { authorization: `Bearer ${token}` } : {}) },
      });
    };

    beforeAll(async () => {
      const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
      if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
          !url.pathname.startsWith("/tt_events_export_test")) {
        throw new Error("Use a dedicated local tt_events_export_test* database");
      }
      dedicatedDatabaseVerified = true;
      await prisma.organization.createMany({
        data: orgs.map((id) => ({ id, name: "Synthetic Export Organization" })),
      });
      await prisma.project.createMany({ data: projects.map((id, i) => ({
        id, slug: `export-${id}`, name: "Synthetic Export Project", organization_id: orgs[i]!,
      })) });
      await prisma.user.create({ data: {
        email, password_hash: hashPassword(password),
        memberships: { create: { organization_id: orgs[0]!, role: "VIEWER" } },
      } });
      await prisma.event.createMany({ data: [
        { ...event, id: "matching-b-" + orgs[0] },
        { ...event, id: "matching-a-" + orgs[0], properties: { note: "needle – čaj" } },
        { ...event, id: "excluded-foreign-" + orgs[0], project_id: projects[1]! },
        { ...event, id: "excluded-app-" + orgs[0], app: "another app" },
        { ...event, id: "excluded-environment-" + orgs[0], environment: "prod" },
        { ...event, id: "excluded-date-" + orgs[0], created_at: new Date("2026-12-02T00:00:00Z") },
        { ...event, id: "excluded-name-" + orgs[0], name: "different" },
        { ...event, id: "excluded-platform-" + orgs[0], platform: "ios" },
        { ...event, id: "excluded-release-" + orgs[0], release: "2.0.0" },
        { ...event, id: "excluded-properties-" + orgs[0], properties: { note: "Čaj" } },
        { ...event, id: "excluded-search-" + orgs[0], properties: { note: "needle" } },
      ] });
      app = await createApp();
      const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password } });
      expect(login.statusCode).toBe(200);
      token = login.json().sessionId;
    }, 30_000);

    afterAll(async () => {
      if (!dedicatedDatabaseVerified) return;
      await app?.close();
      try {
        await prisma.user.deleteMany({ where: { email } });
        await prisma.organization.deleteMany({ where: { id: { in: orgs } } });
      } finally {
        await prisma.$disconnect();
      }
    });

    it("blocks unauthenticated and foreign-tenant requests without attachments", async () => {
      for (const [result, status] of [
        [await exportEvents("json", filters, projects[0], false), 401],
        [await exportEvents("csv", filters, projects[1]), 403],
      ] as const) {
        expect(result.statusCode).toBe(status);
        expect(result.headers["content-disposition"]).toBeUndefined();
      }
    });

    it("exports both occurrences regardless of page and only rows matching every filter", async () => {
      const result = await exportEvents("json", filters);
      expect(result.statusCode).toBe(200);
      expect(result.headers["cache-control"]).toContain("no-store");
      expect(result.headers["content-disposition"]).toBe('attachment; filename="telemetry-events.json"');
      const items = result.json();
      expect(items.map((item: { id: string }) => item.id)).toEqual([
        "matching-b-" + orgs[0], "matching-a-" + orgs[0],
      ]);
      expect(items[0]).toMatchObject({
        created_at: timestamp.toISOString(), app: event.app, environment: event.environment,
        properties: event.properties,
      });
      expect(items[0]).not.toHaveProperty("project_id");
    });

    it("exports actual CSV bytes with safe formula cells and quoted JSON properties", async () => {
      const result = await exportEvents("csv", filters);
      expect(result.statusCode).toBe(200);
      expect(result.headers["content-disposition"]).toBe('attachment; filename="telemetry-events.csv"');
      expect(result.body).toContain('"\'=Formula, ""quoted"""');
      expect(result.body).toContain('"demo & café"');
      expect(result.body).toContain('"2026-12-01T10:00:00.001Z"');
      expect(result.body).toContain('""multiline"":""a\\nb""');
      expect(result.body.split("\r\n")).toHaveLength(4);
    });

    it("groups exact typed JSON values, missing fields and oversized values within tenant and date bounds", async () => {
      const key = "odd.key/č";
      await prisma.event.createMany({ data: [
        { ...event, name: "typed-property", properties: { [key]: 1 } },
        { ...event, name: "typed-property", properties: { [key]: 1 } },
        { ...event, name: "typed-property", properties: { [key]: "1" } },
        { ...event, name: "typed-property", properties: { [key]: null } },
        { ...event, name: "typed-property", properties: { odd: { "key/č": "nested" } } },
        { ...event, name: "typed-property", properties: { [key]: "x".repeat(257) } },
        { ...event, name: "typed-property", properties: { [key]: "foreign" }, project_id: projects[1]! },
        { ...event, name: "typed-property", properties: { [key]: "date" }, created_at: new Date("2026-12-02T00:00:00Z") },
      ] });
      const query = new URLSearchParams({ name: "typed-property", property: key, app: event.app,
        environment: "qa", from: "2026-12-01", to: "2026-12-01" });
      const breakdown = (project: string) => app!.inject({
        method: "GET", url: "/api/events/property-breakdown?" + query,
        headers: { authorization: `Bearer ${token}`, "x-project-id": project },
      });
      const result = await breakdown(projects[0]!);
      expect(result.statusCode).toBe(200);
      expect(result.json()).toMatchObject({ property: key, total: 6, otherCount: 0 });
      expect(result.json().buckets).toEqual(expect.arrayContaining([
        { kind: "value", value: 1, count: 2 },
        { kind: "value", value: "1", count: 1 },
        { kind: "value", value: null, count: 1 },
        { kind: "missing", value: null, count: 1 },
        { kind: "too_long", value: null, count: 1 },
      ]));
      expect((await breakdown(projects[1]!)).statusCode).toBe(403);
    });

    it("lists all matching same-time occurrences across two keyset pages without gaps", async () => {
      const expected = Array.from({ length: 51 }, (_, n) => `drill-${orgs[0]}-${String(n).padStart(2, "0")}`).reverse();
      await prisma.event.createMany({ data: [
        ...expected.map((id) => ({ ...event, id, name: "drill" })),
        { ...event, name: "drill", app: "other-app" },
        { ...event, name: "drill", project_id: projects[1]! },
        { ...event, name: "drill", created_at: new Date("2026-12-02T00:00:00Z") },
      ] });
      const params = new URLSearchParams({ name: "drill", app: event.app, environment: "qa",
        from: "2026-12-01", to: "2026-12-01" });
      const drill = (project: string) => app!.inject({
        method: "GET", url: "/api/events/occurrences?" + params,
        headers: { authorization: `Bearer ${token}`, "x-project-id": project },
      });
      const first = await drill(projects[0]!);
      expect(first.statusCode).toBe(200);
      const page = first.json();
      expect(page.items.map(({ id }: { id: string }) => id)).toEqual(expected.slice(0, 50));
      expect(page.next).toBeTruthy();
      params.set("cursor", page.next);
      const next = await drill(projects[0]!);
      expect(next.statusCode).toBe(200);
      expect(next.json().items.map(({ id }: { id: string }) => id)).toEqual(expected.slice(50));
      expect(next.json().next).toBeNull();
      expect((await drill(projects[1]!)).statusCode).toBe(403);
      params.set("cursor", "bogus");
      expect((await drill(projects[0]!)).statusCode).toBe(400);
    });

    it("rejects a malformed range and refuses an oversized result without an attachment", async () => {
      expect((await exportEvents("json", new URLSearchParams({ from: "broken" }))).statusCode).toBe(400);
      // A single synthetic large row exercises the byte boundary with no large insert count.
      await prisma.event.create({ data: { ...event, name: "large-fixture", properties: {
        chunk: "x".repeat(5 * 1024 * 1024),
      } } });
      const result = await exportEvents("json", new URLSearchParams({ name: "large-fixture" }));
      expect(result.statusCode).toBe(413);
      expect(result.headers["content-disposition"]).toBeUndefined();
      expect(result.body).not.toContain("large-fixture");
    });
  },
);
