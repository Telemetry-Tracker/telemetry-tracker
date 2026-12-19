import { pruneCheckIns } from "../lib/checkins.js";
import { type PrismaClient, type PlanTier } from "@prisma/client";
import { limitsForPlan } from "../config/plans.js";
import { effectivePlanTierForLimits } from "../lib/effective-plan-tier.js";

/** Keyset page size for active projects (`id ASC`, `id > cursor`). */
export const RETENTION_PROJECT_BATCH_SIZE = 100;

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
};

type RetentionProjectRow = {
  id: string;
  organization: {
    plan_tier: PlanTier;
    stripe_subscription_status: string | null;
    deleted_at: Date | null;
  };
};

const projectSelect = {
  id: true,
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

async function retainProject(
  prisma: PrismaClient,
  project: RetentionProjectRow,
  dryRun: boolean
): Promise<{
  occ: number;
  ev: number;
  sess: number;
  eg: number;
  maps: number;
}> {
  const effectiveTier = effectivePlanTierForLimits(
    project.organization.plan_tier,
    project.organization.stripe_subscription_status
  );
  const days = limitsForPlan(effectiveTier).retentionDays;
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const openSessionCutoff = new Date(
    cutoff.getTime() - OPEN_SESSION_RETENTION_GRACE_DAYS * 24 * 60 * 60 * 1000
  );
  const projectId = project.id;

  return prisma.$transaction(async (tx) => {
    await pruneCheckIns(tx, projectId, cutoff, dryRun);
    const occOldWhere = {
      created_at: { lt: cutoff },
      error_group: { project_id: projectId },
    };
    const occStaleWhere = {
      error_group: { project_id: projectId, last_seen: { lt: cutoff } },
    };
    const evWhere = { project_id: projectId, created_at: { lt: cutoff } };
    // Unclosed sessions are evaluated by session start time (`started_at`), not last activity.
    const sessWhere = {
      project_id: projectId,
      OR: [
        { ended_at: { lt: cutoff } },
        { ended_at: null, started_at: { lt: openSessionCutoff } },
      ],
    };
    const egWhere = { project_id: projectId, last_seen: { lt: cutoff } };

    const occOld = dryRun
      ? null
      : await tx.errorOccurrence.deleteMany({ where: occOldWhere });
    const occStale = dryRun
      ? null
      : await tx.errorOccurrence.deleteMany({ where: occStaleWhere });
    const occCount = dryRun
      ? Number(
          (
            await tx.$queryRaw<[{ count: bigint }]>`
                SELECT COUNT(*)::bigint AS count
                FROM "ErrorOccurrence" AS eo
                INNER JOIN "ErrorGroup" AS eg ON eg.id = eo.error_group_id
                WHERE eg.project_id = ${projectId}
                  AND (
                    eo.created_at < ${cutoff}
                    OR eg.last_seen < ${cutoff}
                  )
              `
          )[0]?.count ?? 0
        )
      : occOld!.count + occStale!.count;
    const ev = dryRun
      ? { count: await tx.event.count({ where: evWhere }) }
      : await tx.event.deleteMany({ where: evWhere });
    const sess = dryRun
      ? { count: await tx.session.count({ where: sessWhere }) }
      : await tx.session.deleteMany({ where: sessWhere });
    const eg = dryRun
      ? { count: await tx.errorGroup.count({ where: egWhere }) }
      : await tx.errorGroup.deleteMany({ where: egWhere });

    // Keep maps for releases that still have in-window errors (ErrorGroup.last_seen),
    // even when the map was uploaded before the retention cutoff.
    let mapsCount = 0;
    if (dryRun) {
      const rows = await tx.$queryRaw<[{ count: bigint }]>`
            SELECT COUNT(*)::bigint AS count
            FROM "SourceMapArtifact" AS sma
            WHERE sma.project_id = ${projectId}
              AND sma.uploaded_at < ${cutoff}
              AND NOT EXISTS (
                SELECT 1
                FROM "ErrorGroup" AS eg
                WHERE eg.project_id = sma.project_id
                  AND eg.app = sma.app
                  AND eg.release = sma.release
                  AND eg.last_seen >= ${cutoff}
              )
          `;
      mapsCount = Number(rows[0]?.count ?? 0);
    } else {
      const deleted = await tx.$executeRaw`
            DELETE FROM "SourceMapArtifact" AS sma
            WHERE sma.project_id = ${projectId}
              AND sma.uploaded_at < ${cutoff}
              AND NOT EXISTS (
                SELECT 1
                FROM "ErrorGroup" AS eg
                WHERE eg.project_id = sma.project_id
                  AND eg.app = sma.app
                  AND eg.release = sma.release
                  AND eg.last_seen >= ${cutoff}
              )
          `;
      mapsCount = Number(deleted);
    }

    if (!dryRun) {
      await tx.$executeRaw`
          UPDATE "ErrorGroup" AS eg
          SET occurrences = (
            SELECT COUNT(*)::int FROM "ErrorOccurrence" eo WHERE eo.error_group_id = eg.id
          )
          WHERE eg.project_id = ${projectId}
        `;
    }

    return {
      occ: occCount,
      ev: ev.count,
      sess: sess.count,
      eg: eg.count,
      maps: mapsCount,
    };
  });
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

      try {
        const r = await retainProject(prisma, p, dryRun);
        projectsProcessed += 1;
        errorOccurrencesDeleted += r.occ;
        eventsDeleted += r.ev;
        sessionsDeleted += r.sess;
        errorGroupsDeleted += r.eg;
        sourceMapsDeleted += r.maps;
      } catch (err) {
        projectsFailed += 1;
        console.error(
          JSON.stringify({
            ok: false,
            job: "retention",
            projectId: p.id,
            error: errorMessage(err),
          })
        );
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
