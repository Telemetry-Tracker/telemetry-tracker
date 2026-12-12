import type { PrismaClient } from "@prisma/client";

/** Step 6 — Basic monthly rollup for quota enforcement (`UsageMonthly`). */

/** UTC calendar month `YYYY-MM`. */
export function currentYearMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

/** Reserve units inside the transaction that writes telemetry. */
export async function reserveIngestUnits(
  tx: Pick<PrismaClient, "$executeRaw">,
  projectId: string,
  yearMonth: string,
  units: number,
  limit: number,
): Promise<boolean> {
  const count = await tx.$executeRaw`
    INSERT INTO "UsageMonthly" (id, project_id, year_month, ingest_units, updated_at)
    VALUES (gen_random_uuid(), ${projectId}, ${yearMonth}, ${units}, statement_timestamp() AT TIME ZONE 'UTC')
    ON CONFLICT (project_id, year_month) DO UPDATE
    SET ingest_units = "UsageMonthly".ingest_units + EXCLUDED.ingest_units,
        updated_at = EXCLUDED.updated_at
    WHERE "UsageMonthly".ingest_units <= ${limit - units}
  `;
  return count === 1;
}
