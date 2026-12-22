import { pruneAnalyticsScope } from "./analytics-scope-retention.js";
import { pruneHourlyAnalytics } from "./hourly-analytics-retention.js";
/**
 * CLI: `pnpm --filter api retention [-- --dry-run]`
 * Requires `DATABASE_URL`. Intended for cron / scheduled jobs.
 */
import { prisma } from "../lib/db.js";
import { runRetentionSweep } from "./retention.js";
import { pruneServerRequests } from "./server-request-retention.js";
import { pruneDailyUniqueVisitors } from "./daily-unique-visitors-retention.js";
import { pruneWebAnalytics } from "./web-analytics-retention.js";

const DRY_RUN = process.argv.includes("--dry-run");

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(`Usage: pnpm --filter api retention [-- --dry-run]

Options:
  --dry-run   Count rows that would be pruned without deleting
  --help, -h  Show this help

Production cron (after build): node dist/jobs/run-retention.js
`);
  process.exit(0);
}

async function main(): Promise<void> {
  const result = await runRetentionSweep(prisma, { dryRun: DRY_RUN });
  const webAnalyticsDeleted = await pruneWebAnalytics(prisma, { dryRun: DRY_RUN });
  const serverRequestCountsDeleted = await pruneServerRequests(prisma, { dryRun: DRY_RUN });
  const hourlyAnalyticsDeleted = await pruneHourlyAnalytics(prisma, { dryRun: DRY_RUN });
  const dailyUniqueVisitorsDeleted = await pruneDailyUniqueVisitors(prisma, { dryRun: DRY_RUN });
  const analyticsScopeDeleted = await pruneAnalyticsScope(prisma, { dryRun: DRY_RUN });
  const ok = result.projectsFailed === 0;
  console.log(
    JSON.stringify({ ok, dryRun: DRY_RUN, ...result, webAnalyticsDeleted, serverRequestCountsDeleted, hourlyAnalyticsDeleted, analyticsScopeDeleted, dailyUniqueVisitorsDeleted, at: new Date().toISOString() })
  );
  await prisma.$disconnect();
  if (!ok) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
