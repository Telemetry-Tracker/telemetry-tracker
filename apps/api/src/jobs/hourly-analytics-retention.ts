import { Prisma, type PrismaClient } from "@prisma/client";
import { shiftUtcHours } from "../lib/hourly-analytics.js";

const PAGE_SIZE = 1_000;
const MAX_PAGES = 100;

export async function pruneHourlyAnalytics(db: PrismaClient, { dryRun = false, now = new Date() } = {}) {
  const cutoff = shiftUtcHours(now, -72);
  if (dryRun) return {
    browser: await db.webAnalyticsHourly.count({ where: { hour: { lt: cutoff } } }),
    server: await db.serverRequestHourly.count({ where: { hour: { lt: cutoff } } }),
  };
  async function prune(table: "WebAnalyticsHourly" | "ServerRequestHourly") {
    const relation = Prisma.raw(`"${table}"`);
    let total = 0;
    for (let i = 0; i < MAX_PAGES; i++) {
      const n = await db.$executeRaw`
        WITH expired AS (
          SELECT ctid FROM ${relation} WHERE hour < CAST(${cutoff} AS TIMESTAMPTZ)
          ORDER BY hour, project_id, route_id LIMIT ${PAGE_SIZE} FOR UPDATE SKIP LOCKED
        ) DELETE FROM ${relation} WHERE ctid IN (SELECT ctid FROM expired)
      `;
      total += n;
      if (n < PAGE_SIZE) break;
    }
    return total;
  }
  return { browser: await prune("WebAnalyticsHourly"), server: await prune("ServerRequestHourly") };
}
