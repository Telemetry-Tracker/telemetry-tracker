import type { PrismaClient } from "@prisma/client";
import { oldestWebAnalyticsDay, utcDayString } from "../lib/web-analytics-config.js";

const DELETE_BATCH = 1_000;
const MAX_BATCHES_PER_SWEEP = 50;

/** Fixed retention independent of billing; includes disabled and softly archived projects. */
export async function pruneWebAnalytics(
  prisma: PrismaClient, { dryRun = false, now = new Date() } = {},
): Promise<number> {
  const cutoff = oldestWebAnalyticsDay(now);
  if (dryRun) return prisma.webAnalyticsDaily.count({ where: { day: { lt: cutoff } } });
  let total = 0;
  for (let batch = 0; batch < MAX_BATCHES_PER_SWEEP; batch++) {
    const deleted = await prisma.$executeRaw`
      WITH expired AS (
        SELECT project_id, day, route_id FROM "WebAnalyticsDaily"
        WHERE day < CAST(${utcDayString(cutoff)} AS DATE)
        ORDER BY day, project_id, route_id LIMIT ${DELETE_BATCH} FOR UPDATE SKIP LOCKED
      )
      DELETE FROM "WebAnalyticsDaily" d USING expired e
      WHERE d.day = e.day AND d.project_id = e.project_id AND d.route_id = e.route_id
    `;
    total += deleted;
    if (deleted < DELETE_BATCH) break;
  }
  return total;
}
