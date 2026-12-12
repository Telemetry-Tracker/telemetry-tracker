import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { createProjectApiKey } from "./lib/create-project-api-key.js";
import { prisma } from "./lib/db.js";
import { registerProjectApp } from "./lib/project-apps.js";
import { currentYearMonth } from "./lib/usage-meter.js";

describe.skipIf(process.env.RUN_DB_INTEGRATION_TESTS !== "true")("concurrent ingest admission", () => {
  async function createFixture(app: Awaited<ReturnType<typeof createApp>>, organizationId: string) {
    const project = await prisma.project.create({ data: {
      organization_id: organizationId, name: "Synthetic", slug: "concurrent",
    } });
    const issued = await createProjectApiKey(prisma, project.id, { name: "Synthetic" });
    if (!issued.ok) throw new Error("Could not create fixture key");
    return {
      project,
      usageKey: { project_id: project.id, year_month: currentYearMonth() },
      post: (path: string, payload: Record<string, unknown>) => app.inject({
        method: "POST",
        url: `/ingest/${path}`,
        headers: { authorization: `Bearer ${issued.key.fullKey}` },
        payload: { app: "web", ...payload },
      }),
    };
  }

  async function withProjects(run: (fixtures: Awaited<ReturnType<typeof createFixture>>[]) => Promise<void>) {
    const organizations = await Promise.all([1, 2].map(() =>
      prisma.organization.create({ data: { name: "Synthetic concurrent ingest" } })
    ));
    const app = await createApp();
    try {
      await run(await Promise.all(organizations.map(({ id }) => createFixture(app, id))));
    } finally {
      await app.close();
      await prisma.organization.deleteMany({ where: { id: { in: organizations.map(({ id }) => id) } } });
    }
  }

  it("charges a repeated new session once per tenant and still accepts a close at quota", async () => {
    await withProjects(async ([first, second]) => {
      await prisma.usageMonthly.create({ data: { ...first.usageKey, ingest_units: 249_999 } });
      const sameSession = { session_id: "same-session-id" };
      const requests = await Promise.all([
        ...Array.from({ length: 12 }, () => first.post("session", sameSession)),
        second.post("session", sameSession),
      ]);
      expect(requests.map(({ statusCode }) => statusCode)).toEqual(Array(13).fill(204));
      const ended_at = "2026-07-01T10:00:00.000Z";
      expect((await first.post("session", { ...sameSession, ended_at })).statusCode).toBe(204);

      for (const [fixture, units] of [[first, 250_000], [second, 1]] as const) {
        expect(await prisma.usageMonthly.findUnique({ where: { project_id_year_month: fixture.usageKey } }))
          .toMatchObject({ ingest_units: units });
        const sessions = await prisma.session.findMany({ where: { project_id: fixture.project.id } });
        expect(sessions).toHaveLength(1);
        expect(sessions[0].ended_at).toEqual(fixture === first ? new Date(ended_at) : null);
      }
    });
  });

  it("spends the last monthly unit once across session, error and event writes", async () => {
    await withProjects(async ([fixture]) => {
      await prisma.usageMonthly.create({ data: { ...fixture.usageKey, ingest_units: 249_999 } });
      await prisma.projectApp.create({ data: { project_id: fixture.project.id, name: "web" } });
      const results = await Promise.all([
        fixture.post("session", { session_id: "last-unit" }),
        ...Array.from({ length: 8 }, () => fixture.post("error", { message: "Same synthetic error" })),
        fixture.post("batch", { events: [{ app: "web", name: "last-unit" }] }),
      ]);
      expect(results.filter(({ statusCode }) => statusCode === 204)).toHaveLength(1);
      expect(results.filter(({ statusCode }) => statusCode === 429)).toHaveLength(9);
      expect(await prisma.usageMonthly.findUnique({ where: { project_id_year_month: fixture.usageKey } }))
        .toMatchObject({ ingest_units: 250_000 });

      const where = { project_id: fixture.project.id };
      const [sessions, events, errors, groups] = await Promise.all([
        prisma.session.count({ where }),
        prisma.event.count({ where }),
        prisma.errorOccurrence.count({ where: { error_group: where } }),
        prisma.errorGroup.findMany({ where, select: { occurrences: true } }),
      ]);
      expect(sessions + events + errors).toBe(1);
      expect(groups.reduce((sum, group) => sum + group.occurrences, 0)).toBe(errors);
    });
  });

  it("retains and charges each accepted occurrence without crossing tenant boundaries", async () => {
    await withProjects(async ([first, second]) => {
      const error = { message: "Same synthetic error across both tenants" };
      const requests = await Promise.all([
        ...Array.from({ length: 8 }, () => first.post("error", error)),
        second.post("error", error),
      ]);
      expect(requests.map(({ statusCode }) => statusCode)).toEqual(Array(9).fill(204));
      for (const [fixture, count] of [[first, 8], [second, 1]] as const) {
        const where = { project_id: fixture.project.id };
        expect(await prisma.errorGroup.findMany({ where, select: { occurrences: true } }))
          .toEqual([{ occurrences: count }]);
        expect(await prisma.errorOccurrence.count({ where: { error_group: where } })).toBe(count);
        expect(await prisma.usageMonthly.findUnique({ where: { project_id_year_month: fixture.usageKey } }))
          .toMatchObject({ ingest_units: count });
      }
    });
  });

  it("admits at most one new label when registration races all ingest types for the last app slot", async () => {
    await withProjects(async ([fixture]) => {
      const project_id = fixture.project.id;
      await prisma.projectApp.createMany({ data: Array.from({ length: 4 }, (_, i) => ({
        project_id, name: `registered-${i}`,
      })) });
      const [registration, results] = await Promise.all([
        registerProjectApp(prisma, project_id, { name: "manual" }, { maxAppsPerProject: 5 }),
        Promise.all([
          fixture.post("session", { session_id: "new-app-session", app: "session-app" }),
          fixture.post("error", { message: "New app error", app: "error-app" }),
          fixture.post("batch", { events: [{ app: "event-app", name: "new-app-event" }] }),
        ]),
      ]);
      expect(Number(registration.ok) + results.filter(({ statusCode }) => statusCode === 204).length).toBe(1);
      expect(results.every(({ statusCode }) => statusCode === 403 || statusCode === 204)).toBe(true);
      expect(await prisma.projectApp.count({ where: { project_id, deleted_at: null } })).toBe(5);
    });
  });
});
