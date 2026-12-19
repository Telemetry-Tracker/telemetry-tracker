import { Prisma, type PrismaClient } from "@prisma/client";
import { oldestWebAnalyticsDay, shiftUtcDays, utcDay, utcDayString } from "../lib/web-analytics-config.js";

const PAGE_SIZE = 1_000;
const MAX_PAGES = 250;

export async function pruneServerRequests(
  db: PrismaClient, { dryRun = false, now = new Date() } = {},
): Promise<{ documentRows: number; batchReceipts: number }> {
  const oldest = oldestWebAnalyticsDay(now);
  // Keep a small margin past the two-day admission window so a cleanup
  // crossing UTC midnight cannot remove a receipt from an in-flight batch.
  const retryOverlay = shiftUtcDays(utcDay(now), -6);
  if (dryRun) {
    return {
      documentRows: await db.serverRequestDaily.count({ where: { day: { lt: oldest } } }),
      batchReceipts: await db.serverRequestBatchReceipt.count({ where: { day: { lt: retryOverlay } } }),
    };
  }
  async function cleanup(table: "ServerRequestDaily" | "ServerRequestBatchReceipt", cutoff: Date) {
    // Names come only from the closed union above. ctid is ephemeral within this statement.
    const relation = Prisma.raw(`"${table}"`);
    let total = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
      const deleted = await db.$executeRaw`
        WITH expired AS (
          SELECT ctid FROM ${relation} WHERE day < CAST(${utcDayString(cutoff)} AS DATE)
          ORDER BY day LIMIT ${PAGE_SIZE} FOR UPDATE SKIP LOCKED
        )
        DELETE FROM ${relation} d USING expired e WHERE d.ctid = e.ctid
      `;
      total += deleted;
      if (deleted < PAGE_SIZE) break;
    }
    return total;
  }
  return {
    documentRows: await cleanup("ServerRequestDaily", oldest),
    batchReceipts: await cleanup("ServerRequestBatchReceipt", retryOverlay),
  };
}
