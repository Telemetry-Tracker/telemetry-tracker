import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { PlanTier, type Prisma, type PrismaClient } from "@prisma/client";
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

describe.skipIf(!runDbIntegration)("retention bounded transactions database integration", () => {
  const orgIds: string[] = [];
  afterEach(async () => {
    await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS retention_test_event_delay ON "Event"');
    await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS retention_test_event_delay()');
    await prisma.organization.deleteMany({ where: { id: { in: orgIds.splice(0) } } });
  });

  async function createProject(tier: PlanTier, id: string) {
    const org = await prisma.organization.create({
      data: { name: "Synthetic retention " + id, plan_tier: tier,
        projects: { create: { id, name: "Retention", slug: randomUUID() } } },
    });
    orgIds.push(org.id);
    return id;
  }

  it("prunes large tenants in bounded transactions, retains newer data and is idempotent", async () => {
    const a = await createProject(PlanTier.FREE, "ret-a-" + randomUUID());
    const b = await createProject(PlanTier.PRO, "ret-b-" + randomUUID());
    const old = ago(20 * DAY_MS), recent = ago(HOUR_MS);
    // Exercise every deletion category and the exact boundary policies.
    await prisma.event.createMany({ data: Array.from({ length: 1800 }, (_, i) =>
      ({ id: a + "-old-" + i, project_id: a, app: "web", name: "synthetic", created_at: old })) });
    await prisma.event.createMany({ data: [
      { project_id: a, app: "web", name: "recent", created_at: recent },
      { project_id: b, app: "web", name: "other", created_at: old },
    ] });
    const stale = await prisma.errorGroup.create({ data: { project_id: a, fingerprint: "stale", message: "old", app: "web",
      release: "stale", last_seen: old, occurrences: 5 } });
    const active = await prisma.errorGroup.create({ data: { project_id: a, fingerprint: "active", message: "active", app: "web",
      release: "active", last_seen: recent, occurrences: 7 } });
    await prisma.errorOccurrence.createMany({ data: [
      ...Array.from({ length: 5 }, (_, i) => ({ error_group_id: stale.id, created_at: i === 4 ? recent : old })),
      ...Array.from({ length: 7 }, (_, i) => ({ error_group_id: active.id, created_at: i < 5 ? old : recent })),
    ] });
    await prisma.sourceMapArtifact.createMany({ data: ["active", "stale"].map(release =>
      ({ project_id: a, app: "web", release, bundle_url: release + ".js", content: "{}", sha256: "0", size_bytes: 2, uploaded_at: old })) });
    const monitor = await prisma.checkInMonitor.create({ data: { project_id: a, name: "synthetic", token_hash: randomUUID(),
      token_encrypted: "synthetic", schedule_type: "INTERVAL", interval_seconds: 300, destination_ids: [] } });
    await prisma.checkIn.createMany({ data: Array.from({ length: 1005 }, (_, i) =>
      ({ id: monitor.id + "-" + String(i).padStart(4, "0"), monitor_id: monitor.id, kind: "OK" as const,
        received_at: recent })) });
    await prisma.checkIn.create({ data: { monitor_id: monitor.id, kind: "OK", received_at: old } });
    await prisma.checkInRun.create({ data: { monitor_id: monitor.id, run_id: "old", started_at: old } });
    await prisma.checkInNotice.createMany({ data: [
      { monitor_id: monitor.id, project_id: a, rule: "CHECKIN_DOWN", dedupe_key: randomUUID(), title: "x", body: "x",
        destination_ids: [], delivered_at: old, created_at: old },
      { monitor_id: monitor.id, project_id: a, rule: "CHECKIN_DOWN", dedupe_key: randomUUID(), title: "x", body: "x",
        destination_ids: [], delivered_at: null, created_at: old },
    ] });

    const dry = await runRetentionSweep(prisma, { dryRun: true, rowBatchSize: 250 });
    expect(dry.projectsFailed).toBe(0);
    expect(dry.eventsDeleted).toBe(1800);
    expect(dry.errorOccurrencesDeleted).toBe(10);
    expect(dry.errorGroupsDeleted).toBe(1);
    expect(dry.sourceMapsDeleted).toBe(1);
    expect(await prisma.checkIn.count({ where: { monitor_id: monitor.id } })).toBe(1006);

    // Database-side per-row work deliberately makes a single 1800-row delete
    // exceed Prisma's DEFAULT 5s transaction timeout (no timeout tuning).
    await prisma.$executeRawUnsafe(`CREATE FUNCTION retention_test_event_delay() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF OLD.name = 'synthetic' THEN PERFORM pg_sleep(0.003); END IF; RETURN OLD; END $$`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER retention_test_event_delay BEFORE DELETE ON "Event"
      FOR EACH ROW EXECUTE FUNCTION retention_test_event_delay()`);
    const started = Date.now();
    await expect(prisma.$transaction(async tx => {
      await tx.event.deleteMany({ where: { project_id: a, created_at: { lt: ago(14 * DAY_MS) } } });
      // A following query is how the original sweep surfaced expiration.
      await tx.session.count({ where: { project_id: a } });
    })).rejects.toMatchObject({ code: "P2028" });
    console.log("retention test unbounded timeout ms", Date.now() - started);
    expect(await prisma.event.count({ where: { project_id: a, name: "synthetic" } })).toBe(1800);

    const liveStarted = Date.now();
    const live = await runRetentionSweep(prisma);
    console.log("retention test bounded sweep ms", Date.now() - liveStarted);
    expect(live).toEqual(dry);
    expect(await prisma.event.count({ where: { project_id: a } })).toBe(1);
    expect(await prisma.event.count({ where: { project_id: b } })).toBe(1);
    expect(await prisma.errorGroup.findUnique({ where: { id: stale.id } })).toBeNull();
    expect((await prisma.errorGroup.findUniqueOrThrow({ where: { id: active.id } })).occurrences).toBe(2);
    expect(await prisma.errorOccurrence.count({ where: { error_group_id: active.id } })).toBe(2);
    expect((await prisma.sourceMapArtifact.findMany({ where: { project_id: a } })).map(s => s.release)).toEqual(["active"]);
    expect(await prisma.checkIn.count({ where: { monitor_id: monitor.id } })).toBe(1000);
    expect(await prisma.checkIn.findUnique({ where: { id: monitor.id + "-0004" } })).toBeNull();
    expect(await prisma.checkIn.findUnique({ where: { id: monitor.id + "-0005" } })).not.toBeNull();
    expect(await prisma.checkInRun.count({ where: { monitor_id: monitor.id } })).toBe(0);
    expect(await prisma.checkInNotice.count({ where: { monitor_id: monitor.id } })).toBe(1);
    expect(await runRetentionSweep(prisma, { rowBatchSize: 250 })).toMatchObject({
      projectsFailed: 0, errorOccurrencesDeleted: 0, eventsDeleted: 0, sessionsDeleted: 0,
      errorGroupsDeleted: 0, sourceMapsDeleted: 0,
    });
  }, 30000);

  it("rechecks the live effective plan between batches before deleting more rows", async () => {
    const a = await createProject(PlanTier.FREE, "ret-a-" + randomUUID());
    const old = ago(20 * DAY_MS);
    await prisma.event.createMany({ data: Array.from({ length: 5 }, (_, i) =>
      ({ id: a + "-" + i, project_id: a, app: "web", name: "synthetic", created_at: old })) });
    const baseline = await prisma.project.count({ where: { deleted_at: null, id: { not: a }, organization: { deleted_at: null } } });
    const target = await prisma.project.findUniqueOrThrow({ where: { id: a } });
    // Wrap transaction completion in the QA client, so upgrade occurs after the
    // first actual deletion transaction releases its project/organization locks.
    const realTransaction = prisma.$transaction.bind(prisma);
    let upgraded = false;
    const wrapped = { project: prisma.project, $transaction: async (callback: (tx: Prisma.TransactionClient) => Promise<unknown>) => {
      const result = await realTransaction(callback);
      if (!upgraded && await prisma.event.count({ where: { project_id: a } }) === 3) {
        upgraded = true;
        await prisma.organization.update({ where: { id: target.organization_id }, data: { plan_tier: PlanTier.PRO } });
      }
      return result;
    } };
    const first = await runRetentionSweep(wrapped as unknown as PrismaClient, { rowBatchSize: 2 });
    expect(upgraded).toBe(true);
    expect(first).toMatchObject({ projectsProcessed: baseline, projectsFailed: 1, eventsDeleted: 2 });
    expect(await prisma.event.count({ where: { project_id: a } })).toBe(3);
    expect(await runRetentionSweep(prisma, { rowBatchSize: 2 })).toMatchObject({
      projectsProcessed: baseline + 1, projectsFailed: 0, eventsDeleted: 0,
    });
    expect(await prisma.event.count({ where: { project_id: a } })).toBe(3);
  });

  it("preserves committed counts after a later batch failure and safely resumes", async () => {
    const a = await createProject(PlanTier.FREE, "ret-a-" + randomUUID());
    const b = await createProject(PlanTier.FREE, "ret-b-" + randomUUID());
    const baseline = await prisma.project.count({ where: { deleted_at: null, id: { notIn: [a,b] }, organization: { deleted_at: null } } });
    const old = ago(20 * DAY_MS);
    await prisma.event.createMany({ data: [
      ...Array.from({ length: 5 }, (_, i) => ({ id: a + "-" + i, project_id: a, app: "web",
        name: i === 2 ? "synthetic_fail" : "synthetic", created_at: old })),
      { project_id: b, app: "web", name: "synthetic", created_at: old },
    ] });
    await prisma.$executeRawUnsafe(`CREATE FUNCTION retention_test_event_delay() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF OLD.name = 'synthetic_fail' THEN RAISE EXCEPTION 'synthetic batch failure'; END IF; RETURN OLD; END $$`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER retention_test_event_delay BEFORE DELETE ON "Event"
      FOR EACH ROW EXECUTE FUNCTION retention_test_event_delay()`);
    expect(await runRetentionSweep(prisma, { rowBatchSize: 2 })).toMatchObject({
      projectsProcessed: baseline + 1, projectsFailed: 1, eventsDeleted: 3,
    });
    expect(await prisma.event.count({ where: { project_id: a } })).toBe(3);
    expect(await prisma.event.count({ where: { project_id: b } })).toBe(0);
    await prisma.$executeRawUnsafe('DROP TRIGGER retention_test_event_delay ON "Event"');
    expect(await runRetentionSweep(prisma, { rowBatchSize: 2 })).toMatchObject({
      projectsProcessed: baseline + 2, projectsFailed: 0, eventsDeleted: 3,
    });
    expect(await prisma.event.count({ where: { project_id: a } })).toBe(0);
  });
});
