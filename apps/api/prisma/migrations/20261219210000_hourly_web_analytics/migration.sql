-- Additive, no opt-in or fabricated history.
CREATE TABLE "WebAnalyticsHourly" (
  "project_id" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "hour" TIMESTAMPTZ(0) NOT NULL,
  "route_id" VARCHAR(64) NOT NULL CHECK ("route_id" ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  "pageviews" BIGINT NOT NULL CHECK ("pageviews" > 0),
  CHECK ("hour" = (date_trunc('hour', "hour" AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')),
  PRIMARY KEY ("project_id", "hour", "route_id")
);
CREATE INDEX "WebAnalyticsHourly_hour_project_id_route_id_idx" ON "WebAnalyticsHourly" ("hour", "project_id", "route_id");

CREATE TABLE "ServerRequestHourly" (
  "project_id" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "hour" TIMESTAMPTZ(0) NOT NULL,
  "route_id" VARCHAR(64) NOT NULL CHECK ("route_id" ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  "document_requests" BIGINT NOT NULL CHECK ("document_requests" > 0),
  CHECK ("hour" = (date_trunc('hour', "hour" AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')),
  PRIMARY KEY ("project_id", "hour", "route_id")
);
CREATE INDEX "ServerRequestHourly_hour_project_id_route_id_idx" ON "ServerRequestHourly" ("hour", "project_id", "route_id");

CREATE TABLE "HourlyAnalyticsCoverage" (
  "project_id" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "source" VARCHAR(7) NOT NULL CHECK ("source" IN ('browser', 'server')),
  "first_full_hour" TIMESTAMPTZ(0) NOT NULL,
  CHECK ("first_full_hour" = (date_trunc('hour', "first_full_hour" AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')),
  PRIMARY KEY ("project_id", "source")
);
