import type { PrismaClient } from "@prisma/client";
import { oldestDailyUniqueDay } from "../lib/daily-unique-visitors.js";
import { utcDayString } from "../lib/web-analytics-config.js";

export async function pruneDailyUniqueVisitors(db: PrismaClient, { dryRun = false, now = new Date() } = {}) {
  const cutoff = oldestDailyUniqueDay(now);
  if (dryRun) return db.dailyUniqueVisitorEstimate.count({ where: { day: { lt: cutoff } } });
  let count = 0;
  for (let page = 0; page < 50; page++) {
    const removed = await db.$executeRaw`
      WITH expired AS (
        SELECT ctid FROM "DailyUniqueVisitorEstimate" WHERE day < CAST(${utcDayString(cutoff)} AS DATE)
        ORDER BY day, project_id LIMIT 1000 FOR UPDATE SKIP LOCKED
      ) DELETE FROM "DailyUniqueVisitorEstimate" WHERE ctid IN (SELECT ctid FROM expired)
    `;
    count += removed;
    if (removed < 1000) break;
  }
  return count;
}
