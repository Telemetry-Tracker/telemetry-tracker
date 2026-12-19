import type { PrismaClient } from "@prisma/client";
import { shiftUtcHours } from "../lib/hourly-analytics.js";
import { oldestWebAnalyticsDay } from "../lib/web-analytics-config.js";

export async function pruneAnalyticsScope(db: PrismaClient, { dryRun = false, now = new Date() } = {}) {
  const edges = [{ unit: "day", cutoff: oldestWebAnalyticsDay(now) }, { unit: "hour", cutoff: shiftUtcHours(now, -72) }] as const;
  async function prune(unit: "day" | "hour", cutoff: Date) {
    if (dryRun) return db.analyticsScopeBucket.count({ where: { unit, bucket: { lt: cutoff } } });
    let count = 0;
    for (let page = 0; page < 50; page++) {
      const removed = await db.$executeRaw`
        WITH expired AS (
          SELECT ctid FROM "AnalyticsScopeBucket" WHERE unit = ${unit} AND bucket < CAST(${cutoff} AS TIMESTAMPTZ)
          ORDER BY bucket, project_id LIMIT 1000 FOR UPDATE SKIP LOCKED
        ) DELETE FROM "AnalyticsScopeBucket" WHERE ctid IN (SELECT ctid FROM expired)
      `;
      count += removed;
      if (removed < 1000) break;
    }
    return count;
  }
  return { daily: await prune(edges[0].unit, edges[0].cutoff), hourly: await prune(edges[1].unit, edges[1].cutoff) };
}
