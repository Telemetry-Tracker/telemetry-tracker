-- Off by default. No historical replay, per-visitor state, cohort data or identifiers.
CREATE TABLE "DailyUniqueVisitorSettings" (
  "project_id" TEXT NOT NULL PRIMARY KEY REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "first_eligible_day" DATE,
  CHECK (NOT "enabled" OR "first_eligible_day" IS NOT NULL)
);

CREATE TABLE "DailyUniqueVisitorEstimate" (
  "project_id" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "day" DATE NOT NULL,
  "status" VARCHAR(10) NOT NULL,
  "estimate" INTEGER,
  PRIMARY KEY ("project_id", "day"),
  CONSTRAINT "DailyUniqueVisitorEstimate_minimized_payload" CHECK (
    ("status" = 'available' AND "estimate" IS NOT NULL AND "estimate" BETWEEN 10 AND 1000000000)
    OR ("status" IN ('suppressed', 'incomplete') AND "estimate" IS NULL)
  )
);
CREATE INDEX "DailyUniqueVisitorEstimate_day_project_id_idx" ON "DailyUniqueVisitorEstimate" ("day", "project_id");
