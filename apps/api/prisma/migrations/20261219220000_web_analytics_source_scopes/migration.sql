-- Owner-approved source mappings and separate aggregates only. Do not copy historical project totals.
CREATE TABLE "AnalyticsScopeMapping" (
  "project_id" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "source" VARCHAR(7) NOT NULL CHECK ("source" IN ('browser', 'server')),
  "source_key" VARCHAR(255) NOT NULL,
  "app" VARCHAR(64) NOT NULL,
  "environment" VARCHAR(32) NOT NULL,
  "starts_at" TIMESTAMPTZ NOT NULL,
  PRIMARY KEY ("project_id", "source", "source_key")
);

CREATE TABLE "AnalyticsScopeBucket" (
  "project_id" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "source" VARCHAR(7) NOT NULL CHECK ("source" IN ('browser', 'server')),
  "unit" VARCHAR(4) NOT NULL CHECK ("unit" IN ('day', 'hour')),
  "app" VARCHAR(64) NOT NULL,
  "environment" VARCHAR(32) NOT NULL,
  "bucket" TIMESTAMPTZ(0) NOT NULL,
  "route_id" VARCHAR(64) NOT NULL,
  "count" BIGINT NOT NULL CHECK ("count" > 0),
  CHECK ("bucket" = (date_trunc("unit", "bucket" AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')),
  PRIMARY KEY ("project_id", "source", "unit", "bucket", "app", "environment", "route_id")
);
CREATE INDEX "AnalyticsScopeBucket_unit_bucket_project_id_idx" ON "AnalyticsScopeBucket" ("unit", "bucket", "project_id");
