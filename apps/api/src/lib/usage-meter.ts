import type { PrismaClient } from "@prisma/client";

/** Step 6 — Basic monthly rollup for quota enforcement (`UsageMonthly`). */

/** UTC calendar month `YYYY-MM`. */
export function currentYearMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

/** Increment monthly ingest counter (best-effort; quota enforcement can read the same row). */
export async function addIngestUnits(
  prisma: PrismaClient,
  projectId: string,
  units: number
): Promise<void> {
  if (units <= 0) return;
  const yearMonth = currentYearMonth();
  await prisma.usageMonthly.upsert({
    where: {
      project_id_year_month: {
        project_id: projectId,
        year_month: yearMonth,
      },
    },
    create: {
      project_id: projectId,
      year_month: yearMonth,
      ingest_units: units,
    },
    update: {
      ingest_units: { increment: units },
    },
  });
}

/** Reserve units inside the event transaction, after earlier quota validation. */
export async function reserveEventIngestUnits(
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
