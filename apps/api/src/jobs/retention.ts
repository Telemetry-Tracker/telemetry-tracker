import { pruneCheckIns } from "../lib/checkins.js";
import { Prisma, type PrismaClient, type PlanTier } from "@prisma/client";
import { limitsForPlan } from "../config/plans.js";
import { effectivePlanTierForLimits } from "../lib/effective-plan-tier.js";

/** Keyset page size for active projects (`id ASC`, `id > cursor`). */
export const RETENTION_PROJECT_BATCH_SIZE = 100;
/** Maximum rows deleted in a committed transaction. No transaction timeout increase. */
export const RETENTION_ROW_BATCH_SIZE = 500;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Extra days beyond plan `retentionDays` before unclosed (`ended_at = null`)
 * sessions are pruned based on session start time (`started_at`), not last activity.
 */
export const OPEN_SESSION_RETENTION_GRACE_DAYS = 7;

export type RetentionSweepResult = {
  projectsProcessed: number;
  projectsFailed: number;
  errorOccurrencesDeleted: number;
  eventsDeleted: number;
  sessionsDeleted: number;
  errorGroupsDeleted: number;
  sourceMapsDeleted: number;
};

export type RetentionSweepOptions = {
  /** When true, count rows that would be deleted without mutating the database. */
  dryRun?: boolean;
  /** Override {@link RETENTION_PROJECT_BATCH_SIZE} (clamped to 1–1000). */
  projectBatchSize?: number;
  /** Override row batch size (clamped to 1–500), useful for isolated QA. */
  rowBatchSize?: number;
};

type RetentionProjectRow = {
  id: string;
  organization_id: string;
  organization: {
    plan_tier: PlanTier;
    stripe_subscription_status: string | null;
    deleted_at: Date | null;
  };
};

const projectSelect = {
  id: true,
  organization_id: true,
  organization: {
    select: {
      plan_tier: true,
      stripe_subscription_status: true,
      deleted_at: true,
    },
  },
} as const;

function resolveProjectBatchSize(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw)) {
    return RETENTION_PROJECT_BATCH_SIZE;
  }
  return Math.min(1000, Math.max(1, Math.floor(raw)));
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function fetchProjectBatch(
  prisma: PrismaClient,
  cursorId: string | undefined,
  take: number
): Promise<RetentionProjectRow[]> {
  return prisma.project.findMany({
    where: {
      deleted_at: null,
      ...(cursorId ? { id: { gt: cursorId } } : {}),
    },
    orderBy: { id: "asc" },
    take,
    select: projectSelect,
  });
}

type Tx = Prisma.TransactionClient;
type Counts = { occ: number; ev: number; sess: number; eg: number; maps: number };
const emptyCounts = (): Counts => ({ occ: 0, ev: 0, sess: 0, eg: 0, maps: 0 });
const tierFor = (p: RetentionProjectRow) => effectivePlanTierForLimits(
  p.organization.plan_tier, p.organization.stripe_subscription_status,
);

function resolveRowBatchSize(raw: number | undefined): number {
  return raw === undefined || !Number.isFinite(raw)
    ? RETENTION_ROW_BATCH_SIZE : Math.min(RETENTION_ROW_BATCH_SIZE, Math.max(1, Math.floor(raw)));
}

/**
 * Re-read and share-lock this exact project and its organization for each
 * transaction. If a plan changes, an archive starts, or ownership changes,
 * stop before deleting more; a later sweep calculates a fresh cutoff.
 */
async function verifyTarget(tx: Tx, project: RetentionProjectRow): Promise<void> {
  const rows = await tx.$queryRaw<{
    organization_id: string;
    plan_tier: PlanTier;
    stripe_subscription_status: string | null;
  }[]>`
    SELECT p.organization_id, o.plan_tier, o.stripe_subscription_status
    FROM "Project" p JOIN "Organization" o ON o.id = p.organization_id
    WHERE p.id = ${project.id} AND p.deleted_at IS NULL AND o.deleted_at IS NULL
    FOR SHARE OF p, o
  `;
  const live = rows[0];
  if (!live || live.organization_id !== project.organization_id ||
      effectivePlanTierForLimits(live.plan_tier, live.stripe_subscription_status) !== tierFor(project)) {
    throw new Error("Retention target or effective plan changed; retry next sweep");
  }
}

async function transaction<T>(
  prisma: PrismaClient, project: RetentionProjectRow, work: (tx: Tx) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async tx => {
    await verifyTarget(tx, project);
    return work(tx);
  });
}

/** All interpolated SQL fragments are fixed, caller-owned SQL (no input identifiers). */
async function deletePage(
  tx: Tx, table: Prisma.Sql, predicate: Prisma.Sql, order: Prisma.Sql, size: number,
): Promise<number> {
  // Lock only the selected deletion set. Do not SKIP LOCKED: a locked eligible row
  // is a retryable project failure, not a silently incomplete successful sweep.
  return tx.$executeRaw`
    WITH expired AS (
      SELECT t.id FROM ${table} AS t WHERE ${predicate}
      ORDER BY ${order} LIMIT ${size} FOR UPDATE
    )
    DELETE FROM ${table} AS t WHERE t.id IN (SELECT id FROM expired) AND ${predicate}
  `;
}

async function drain(
  prisma: PrismaClient, project: RetentionProjectRow, pageSize: number,
  page: (tx: Tx) => Promise<number>, committed: (count: number) => void = () => {},
): Promise<void> {
  for (;;) {
    const removed = await transaction(prisma, project, page);
    // Only count committed writes, including earlier batches if a later one fails.
    committed(removed);
    if (removed < pageSize) return;
  }
}

function mapsPredicate(projectId: string, cutoff: Date) {
  return Prisma.sql`t.project_id = ${projectId} AND t.uploaded_at < (${cutoff}::timestamptz AT TIME ZONE 'UTC')
    AND NOT EXISTS (
      SELECT 1 FROM "ErrorGroup" eg WHERE eg.project_id = t.project_id
        AND eg.app = t.app AND eg.release = t.release AND eg.last_seen >= (${cutoff}::timestamptz AT TIME ZONE 'UTC')
    )`;
}

async function dryRunProject(
  prisma: PrismaClient, project: RetentionProjectRow, cutoff: Date, openSessionCutoff: Date,
): Promise<Counts> {
  // Independent read-only statements avoid the 5s aggregate interactive
  // transaction deadline. Counts are an estimate, not a cross-table snapshot.
  const projectId = project.id;
  await transaction(prisma, project, tx => pruneCheckIns(tx, projectId, cutoff, true));
  const occ = await transaction(prisma, project, tx => tx.$queryRaw<[{ count: bigint }]>`
    SELECT COUNT(*)::bigint AS count FROM "ErrorOccurrence" eo
    JOIN "ErrorGroup" eg ON eg.id = eo.error_group_id
    WHERE eg.project_id = ${projectId}
      AND (eo.created_at < (${cutoff}::timestamptz AT TIME ZONE 'UTC') OR eg.last_seen < (${cutoff}::timestamptz AT TIME ZONE 'UTC'))
  `);
  const ev = await transaction(prisma, project, tx => tx.event.count({
    where: { project_id: projectId, created_at: { lt: cutoff } },
  }));
  const sess = await transaction(prisma, project, tx => tx.session.count({
    where: { project_id: projectId, OR: [
      { ended_at: { lt: cutoff } },
      { ended_at: null, started_at: { lt: openSessionCutoff } },
    ] },
  }));
  const eg = await transaction(prisma, project, tx => tx.errorGroup.count({
    where: { project_id: projectId, last_seen: { lt: cutoff } },
  }));
  const maps = await transaction(prisma, project, tx => tx.$queryRaw<[{ count: bigint }]>`
    SELECT COUNT(*)::bigint AS count FROM "SourceMapArtifact" t WHERE ${mapsPredicate(projectId, cutoff)}
  `);
  return { occ: Number(occ[0]?.count ?? 0), ev, sess, eg, maps: Number(maps[0]?.count ?? 0) };
}

async function pruneProjectCheckIns(
  prisma: PrismaClient, project: RetentionProjectRow, cutoff: Date, size: number,
): Promise<void> {
  const projectId = project.id;
  let cursor: string | undefined;
  for (;;) {
    const monitors = await transaction(prisma, project, tx => tx.checkInMonitor.findMany({
      where: { project_id: projectId, ...(cursor ? { id: { gt: cursor } } : {}) },
      orderBy: { id: "asc" }, take: size, select: { id: true },
    }));
    if (!monitors.length) break;
    for (const { id } of monitors) {
      // Only a constant-sized boundary lookup per monitor, rather than a full
      // project-wide window sort/recount on every page. Tie-break by ID as before.
      await drain(prisma, project, size, async tx => {
        const live = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "CheckInMonitor"
          WHERE id = ${id} AND project_id = ${projectId} FOR UPDATE
        `;
        if (!live.length) return 0;
        const eligible = Prisma.sql`t.monitor_id = ${id}
          AND (t.received_at < (${cutoff}::timestamptz AT TIME ZONE 'UTC') OR (t.received_at, t.id) < (
            SELECT c.received_at, c.id FROM "CheckIn" c WHERE c.monitor_id = ${id}
            ORDER BY c.received_at DESC, c.id DESC OFFSET 999 LIMIT 1
          ))`;
        return deletePage(tx, Prisma.sql`"CheckIn"`, eligible, Prisma.sql`t.received_at, t.id`, size);
      });
      await drain(prisma, project, size, tx => deletePage(tx, Prisma.sql`"CheckInRun"`,
        Prisma.sql`t.monitor_id = ${id} AND EXISTS (
          SELECT 1 FROM "CheckInMonitor" m WHERE m.id = t.monitor_id AND m.project_id = ${projectId}
        ) AND (t.finished_at < (${cutoff}::timestamptz AT TIME ZONE 'UTC') OR t.started_at < (${cutoff}::timestamptz AT TIME ZONE 'UTC'))`,
        Prisma.sql`t.started_at, t.id`, size));
    }
    cursor = monitors[monitors.length - 1]!.id;
    if (monitors.length < size) break;
  }
  await drain(prisma, project, size, tx => deletePage(tx, Prisma.sql`"CheckInNotice"`,
    Prisma.sql`t.project_id = ${projectId} AND t.delivered_at IS NOT NULL AND t.created_at < (${cutoff}::timestamptz AT TIME ZONE 'UTC')`,
    Prisma.sql`t.created_at, t.id`, size));
}

async function pruneProjectErrors(
  prisma: PrismaClient, project: RetentionProjectRow, cutoff: Date, size: number, counts: Counts,
): Promise<void> {
  let cursor: string | undefined;
  for (;;) {
    const groups = await transaction(prisma, project, tx => tx.errorGroup.findMany({
      where: {
        project_id: project.id, ...(cursor ? { id: { gt: cursor } } : {}),
        OR: [{ last_seen: { lt: cutoff } }, { occurrences_list: { some: { created_at: { lt: cutoff } } } }],
      },
      orderBy: { id: "asc" }, take: size, select: { id: true },
    }));
    if (!groups.length) break;
    for (const { id } of groups) {
      await drain(prisma, project, size, async tx => {
        // Acquire the parent first, then inspect children: same ordering as ingest.
        // Foreign-key writes cannot create a child while this lock is held.
        const group = await tx.$queryRaw<{ last_seen: Date }[]>`
          SELECT last_seen FROM "ErrorGroup" WHERE id = ${id} AND project_id = ${project.id} FOR UPDATE
        `;
        if (!group.length) return 0;
        const eligible = Prisma.sql`t.error_group_id = ${id} AND (
          t.created_at < (${cutoff}::timestamptz AT TIME ZONE 'UTC') OR EXISTS (
            SELECT 1 FROM "ErrorGroup" eg WHERE eg.id = t.error_group_id
            AND eg.project_id = ${project.id} AND eg.last_seen < (${cutoff}::timestamptz AT TIME ZONE 'UTC')
          ))`;
        const removed = await deletePage(tx, Prisma.sql`"ErrorOccurrence"`, eligible,
          Prisma.sql`t.created_at, t.id`, size);
        if (removed) {
          // Update only for rows actually deleted in this transaction. Unlike a
          // global recount this preserves concurrent ingest increments, and is
          // safe if a later batch times out, without scanning all retained rows.
          await tx.$executeRaw`
            UPDATE "ErrorGroup" SET occurrences = GREATEST(0, occurrences - ${removed}::int)
            WHERE id = ${id} AND project_id = ${project.id}
          `;
        }
        return removed;
      }, n => { counts.occ += n; });
      const removedGroup = await transaction(prisma, project, async tx => {
        // Lock before the second statement so its READ COMMITTED snapshot sees
        // any child inserted by the previous lock owner. Never cascade an
        // unbounded child collection, including newly inserted occurrences.
        const rows = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "ErrorGroup" WHERE id = ${id} AND project_id = ${project.id}
          AND last_seen < (${cutoff}::timestamptz AT TIME ZONE 'UTC') FOR UPDATE
        `;
        if (!rows.length) return 0;
        const removed = await tx.$executeRaw`
          DELETE FROM "ErrorGroup" eg WHERE eg.id = ${id} AND eg.project_id = ${project.id}
          AND eg.last_seen < (${cutoff}::timestamptz AT TIME ZONE 'UTC')
          AND NOT EXISTS (SELECT 1 FROM "ErrorOccurrence" eo WHERE eo.error_group_id = eg.id)
        `;
        if (!removed) throw new Error("Stale error group changed while draining; retry next sweep");
        return removed;
      });
      counts.eg += removedGroup;
    }
    cursor = groups[groups.length - 1]!.id;
    if (groups.length < size) break;
  }
}

async function retainProject(
  prisma: PrismaClient, project: RetentionProjectRow, dryRun: boolean, size: number, counts: Counts,
): Promise<void> {
  const cutoff = new Date(Date.now() - limitsForPlan(tierFor(project)).retentionDays * DAY_MS);
  const openSessionCutoff = new Date(cutoff.getTime() - OPEN_SESSION_RETENTION_GRACE_DAYS * DAY_MS);
  if (dryRun) {
    Object.assign(counts, await dryRunProject(prisma, project, cutoff, openSessionCutoff));
    return;
  }
  const id = project.id;
  await pruneProjectCheckIns(prisma, project, cutoff, size);
  await pruneProjectErrors(prisma, project, cutoff, size, counts);
  await drain(prisma, project, size, tx => deletePage(tx, Prisma.sql`"Event"`,
    Prisma.sql`t.project_id = ${id} AND t.created_at < (${cutoff}::timestamptz AT TIME ZONE 'UTC')`,
    Prisma.sql`t.created_at, t.id`, size), n => { counts.ev += n; });
  // Closed sessions use ended_at, unclosed sessions retain the existing grace.
  await drain(prisma, project, size, tx => deletePage(tx, Prisma.sql`"Session"`,
    Prisma.sql`t.project_id = ${id} AND (t.ended_at < (${cutoff}::timestamptz AT TIME ZONE 'UTC')
      OR (t.ended_at IS NULL AND t.started_at < (${openSessionCutoff}::timestamptz AT TIME ZONE 'UTC')))`,
    Prisma.sql`t.started_at, t.id`, size), n => { counts.sess += n; });
  await drain(prisma, project, size, tx => deletePage(tx, Prisma.sql`"SourceMapArtifact"`,
    mapsPredicate(id, cutoff), Prisma.sql`t.uploaded_at, t.id`, size), n => { counts.maps += n; });
}

/**
 * Deletes telemetry rows older than each project's org plan `retentionDays`.
 * Run on a schedule (e.g. nightly cron) via `pnpm --filter api exec tsx src/jobs/run-retention.ts`.
 *
 * Projects are loaded in keyset batches (`id ASC`). A failure for one project is
 * logged and counted; remaining projects are still attempted. The CLI exits
 * non-zero when `projectsFailed > 0` after the sweep.
 */
export async function runRetentionSweep(
  prisma: PrismaClient,
  options: RetentionSweepOptions = {}
): Promise<RetentionSweepResult> {
  const { dryRun = false } = options;
  const batchSize = resolveProjectBatchSize(options.projectBatchSize);
  const rowBatchSize = resolveRowBatchSize(options.rowBatchSize);

  let errorOccurrencesDeleted = 0;
  let eventsDeleted = 0;
  let sessionsDeleted = 0;
  let errorGroupsDeleted = 0;
  let sourceMapsDeleted = 0;
  let projectsProcessed = 0;
  let projectsFailed = 0;
  let cursorId: string | undefined;

  for (;;) {
    const batch = await fetchProjectBatch(prisma, cursorId, batchSize);
    if (batch.length === 0) break;

    for (const p of batch) {
      if (p.organization.deleted_at) continue;

      const r = emptyCounts();
      try {
        await retainProject(prisma, p, dryRun, rowBatchSize, r);
        projectsProcessed += 1;
      } catch (err) {
        projectsFailed += 1;
        console.error(
          JSON.stringify({
            ok: false,
            job: "retention",
            projectId: p.id,
            error: errorMessage(err),
            committed: r,
          })
        );
      } finally {
        errorOccurrencesDeleted += r.occ;
        eventsDeleted += r.ev;
        sessionsDeleted += r.sess;
        errorGroupsDeleted += r.eg;
        sourceMapsDeleted += r.maps;
      }
    }

    cursorId = batch[batch.length - 1]!.id;
    if (batch.length < batchSize) break;
  }

  return {
    projectsProcessed,
    projectsFailed,
    errorOccurrencesDeleted,
    eventsDeleted,
    sessionsDeleted,
    errorGroupsDeleted,
    sourceMapsDeleted,
  };
}
