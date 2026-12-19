import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { PlanTier } from "@prisma/client";
import { runRetentionSweep } from "./jobs/retention.js";
import { prisma } from "./lib/db.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function ago(ms: number): Date {
  return new Date(Date.now() - ms);
}

const runDbIntegration = process.env.RUN_DB_INTEGRATION_TESTS === "true";

describe.skipIf(!runDbIntegration)("retention sweep database integration", () => {
  const createdOrgIds: string[] = [];

  afterEach(async () => {
    if (createdOrgIds.length > 0) {
      await prisma.organization.deleteMany({
        where: { id: { in: createdOrgIds.splice(0) } },
      });
    }
  });

  it("applies the open-session started_at cutoff per project and keeps recent events on pruned open sessions", async () => {
    const freeOrg = await prisma.organization.create({
      data: {
        name: `Retention Free ${randomUUID().slice(0, 8)}`,
        plan_tier: PlanTier.FREE,
        projects: {
          create: { name: "Free Project", slug: `ret-free-${randomUUID()}` },
        },
      },
      include: { projects: true },
    });
    createdOrgIds.push(freeOrg.id);
    const projectA = freeOrg.projects[0]!;

    // PRO plan has retentionDays = 90 (vs FREE retentionDays = 14 + 7d grace = 21d),
    // so rows aged 20-25d test project isolation across different plan cutoffs.
    const proOrg = await prisma.organization.create({
      data: {
        name: `Retention Pro ${randomUUID().slice(0, 8)}`,
        plan_tier: PlanTier.PRO,
        projects: {
          create: { name: "Pro Project", slug: `ret-pro-${randomUUID()}` },
        },
      },
      include: { projects: true },
    });
    createdOrgIds.push(proOrg.id);
    const projectB = proOrg.projects[0]!;

    await prisma.session.createMany({
      data: [
        {
          project_id: projectA.id,
          session_id: "closed-expired",
          app: "web",
          started_at: ago(16 * DAY_MS),
          ended_at: ago(14 * DAY_MS + HOUR_MS),
        },
        {
          project_id: projectA.id,
          session_id: "closed-active",
          app: "web",
          started_at: ago(25 * DAY_MS),
          ended_at: ago(14 * DAY_MS - HOUR_MS),
        },
        {
          project_id: projectA.id,
          session_id: "open-in-grace",
          app: "web",
          started_at: ago(21 * DAY_MS - HOUR_MS),
          ended_at: null,
        },
        {
          project_id: projectA.id,
          session_id: "open-stale-with-recent-event",
          app: "web",
          started_at: ago(21 * DAY_MS + HOUR_MS),
          ended_at: null,
        },
        {
          project_id: projectB.id,
          session_id: "other-closed",
          app: "web",
          started_at: ago(25 * DAY_MS),
          ended_at: ago(20 * DAY_MS),
        },
        {
          project_id: projectB.id,
          session_id: "other-open",
          app: "web",
          started_at: ago(25 * DAY_MS),
          ended_at: null,
        },
      ],
    });

    const recentEvent = await prisma.event.create({
      data: {
        project_id: projectA.id,
        app: "web",
        name: "page_view",
        session_id: "open-stale-with-recent-event",
        created_at: ago(HOUR_MS),
      },
    });

    const otherEvent = await prisma.event.create({
      data: {
        project_id: projectB.id,
        app: "web",
        name: "page_view",
        session_id: "other-open",
        created_at: ago(20 * DAY_MS),
      },
    });

    const dryResult = await runRetentionSweep(prisma, { dryRun: true });
    expect(dryResult.projectsFailed).toBe(0);
    expect(dryResult.sessionsDeleted).toBeGreaterThanOrEqual(2);
    expect(
      await prisma.session.count({ where: { project_id: projectA.id } })
    ).toBe(4);
    expect(
      await prisma.session.count({ where: { project_id: projectB.id } })
    ).toBe(2);
    expect(
      await prisma.event.count({ where: { id: { in: [recentEvent.id, otherEvent.id] } } })
    ).toBe(2);

    const liveResult = await runRetentionSweep(prisma);
    expect(liveResult.projectsFailed).toBe(0);
    expect(liveResult.sessionsDeleted).toBe(dryResult.sessionsDeleted);
    expect(liveResult.eventsDeleted).toBe(dryResult.eventsDeleted);

    const remainingASessions = await prisma.session.findMany({
      where: { project_id: projectA.id },
      orderBy: { session_id: "asc" },
      select: { session_id: true },
    });
    expect(remainingASessions.map((s) => s.session_id)).toEqual([
      "closed-active",
      "open-in-grace",
    ]);

    // The open session was pruned because started_at passed cutoff + 7d, while its
    // recent event remains (Event retention uses Event.created_at, not session deletion).
    expect(
      await prisma.event.findUnique({ where: { id: recentEvent.id } })
    ).not.toBeNull();

    // Project B (PRO 90d retention) stays untouched even though its rows exceed Project A's cutoffs.
    const remainingBSessions = await prisma.session.findMany({
      where: { project_id: projectB.id },
      orderBy: { session_id: "asc" },
      select: { session_id: true },
    });
    expect(remainingBSessions.map((s) => s.session_id)).toEqual([
      "other-closed",
      "other-open",
    ]);
    expect(
      await prisma.event.findUnique({ where: { id: otherEvent.id } })
    ).not.toBeNull();
  });
});
