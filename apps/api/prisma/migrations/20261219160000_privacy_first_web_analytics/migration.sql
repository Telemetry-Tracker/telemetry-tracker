-- No opt-ins, backfill, or raw event storage: projects start disabled.
CREATE TABLE "WebAnalyticsSettings" (
  "project_id" TEXT NOT NULL PRIMARY KEY,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "allowed_origins" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "routes" JSONB NOT NULL DEFAULT '[]',
  CONSTRAINT "WebAnalyticsSettings_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "WebAnalyticsSettings_origin_limit" CHECK (cardinality("allowed_origins") <= 16),
  CONSTRAINT "WebAnalyticsSettings_route_limit" CHECK (jsonb_array_length("routes") <= 50),
  CONSTRAINT "WebAnalyticsSettings_enabled_dimensions" CHECK (NOT "enabled" OR (cardinality("allowed_origins") > 0 AND jsonb_array_length("routes") > 0))
);

CREATE TABLE "WebAnalyticsDaily" (
  "project_id" TEXT NOT NULL,
  "day" DATE NOT NULL,
  "route_id" VARCHAR(64) NOT NULL,
  "pageviews" BIGINT NOT NULL DEFAULT 0,
  CONSTRAINT "WebAnalyticsDaily_pkey" PRIMARY KEY ("project_id", "day", "route_id"),
  CONSTRAINT "WebAnalyticsDaily_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "WebAnalyticsDaily_route_id_pattern" CHECK ("route_id" ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  CONSTRAINT "WebAnalyticsDaily_nonnegative_count" CHECK ("pageviews" >= 0)
);
CREATE INDEX "WebAnalyticsDaily_day_project_id_route_id_idx" ON "WebAnalyticsDaily" ("day", "project_id", "route_id");
