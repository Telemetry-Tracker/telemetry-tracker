-- Pilot only and off by default. Never used for general analytics or any public report.
-- No historical replay, per-visitor state, cohort data or identifiers.
CREATE TABLE "DailyUniquePilotEstimate" (
  "project_id" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "day" DATE NOT NULL,
  "status" VARCHAR(10) NOT NULL,
  "estimate" INTEGER,
  PRIMARY KEY ("project_id", "day"),
  CONSTRAINT "DailyUniquePilotEstimate_minimized_payload" CHECK (
    ("status" = 'available' AND "estimate" IS NOT NULL AND "estimate" BETWEEN 0 AND 1000000000)
    OR ("status" = 'incomplete' AND "estimate" IS NULL)
  )
);
CREATE INDEX "DailyUniquePilotEstimate_day_project_id_idx" ON "DailyUniquePilotEstimate" ("day", "project_id");

-- Host readiness is a replace-only signal; the app rejects observations after five minutes.
CREATE TABLE "DailyUniquePilotReadiness" (
  "project_id" TEXT NOT NULL PRIMARY KEY REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "profile_id" VARCHAR(64) NOT NULL,
  "build_sha" VARCHAR(40) NOT NULL,
  "first_eligible_day" DATE NOT NULL,
  "key_binding" VARCHAR(64) NOT NULL,
  "observed_at" TIMESTAMPTZ NOT NULL
);
