-- Aggregated, read-only reporting views for the Tacko events in the default (legacy) project (DEFAULT_LEGACY_PROJECT_ID; app "Tacko": tacko.io + the AI Chat Handoff extension).
-- The views run with the owner's rights, so analytics_ro can read these counts without
-- SELECT on "Event".properties or "Event".anonymous_id. Raw IDs are never returned: only counts, and unique_anon_ids is
-- a count(DISTINCT anonymous_id). Property values are re-validated here (token / path / enum patterns), so a malformed
-- or unexpected value shows as NULL instead of leaking. Only extension events carry anonymous_id; web events show 0.
-- Time: created_at is stored in UTC; day_lj / bucket_lj are Europe/Ljubljana local time.
--
-- Rollback (no data is changed by this migration):
--   DROP VIEW public.analytics_tacko_event_15min, public.analytics_tacko_event_daily;

CREATE VIEW public.analytics_tacko_event_daily
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  ((e.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Ljubljana')::date AS day_lj,
  e.platform,
  e.name,
  CASE
    WHEN jsonb_typeof(e.properties -> 'reason') = 'string'
     AND (e.properties ->> 'reason') ~ '^[A-Za-z0-9_.:>-]{1,64}$'
    THEN e.properties ->> 'reason'
    ELSE NULL
  END AS reason,
  CASE
    WHEN jsonb_typeof(e.properties -> 'source') = 'string'
     AND (e.properties ->> 'source') ~ '^[A-Za-z0-9_.:>-]{1,64}$'
    THEN e.properties ->> 'source'
    ELSE NULL
  END AS source_slug,
  CASE
    WHEN jsonb_typeof(e.properties -> 'path') = 'string'
     AND (e.properties ->> 'path') ~ '^/[A-Za-z0-9/_.-]{0,119}$'
    THEN e.properties ->> 'path'
    ELSE NULL
  END AS path,
  CASE
    WHEN jsonb_typeof(e.properties -> 'version') = 'string'
     AND (e.properties ->> 'version') ~ '^[A-Za-z0-9_.:>-]{1,64}$'
    THEN e.properties ->> 'version'
    ELSE NULL
  END AS version,
  CASE
    WHEN jsonb_typeof(e.properties -> 'from_version') = 'string'
     AND (e.properties ->> 'from_version') ~ '^[A-Za-z0-9_.:>-]{1,64}$'
    THEN e.properties ->> 'from_version'
    ELSE NULL
  END AS from_version,
  CASE
    WHEN jsonb_typeof(e.properties -> 'direction') = 'string'
     AND (e.properties ->> 'direction') ~ '^[A-Za-z0-9_.:>-]{1,64}$'
    THEN e.properties ->> 'direction'
    ELSE NULL
  END AS direction,
  CASE
    WHEN jsonb_typeof(e.properties -> 'plan') = 'string'
     AND (e.properties ->> 'plan') IN ('free', 'pro')
    THEN e.properties ->> 'plan'
    ELSE NULL
  END AS plan,
  COALESCE(jsonb_typeof(e.properties -> 'internal') = 'string' AND (e.properties ->> 'internal') = 'true', false) AS is_internal,
  count(*)::bigint AS events,
  count(DISTINCT e.anonymous_id)::bigint AS unique_anon_ids
FROM public."Event" e
WHERE e.project_id = 'a0000000-0000-4000-8000-000000000002'
  AND e.app = 'Tacko'
GROUP BY 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11;

-- 15-minute buckets for the last 14 days ("since 10:33" style questions).
CREATE VIEW public.analytics_tacko_event_15min
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  to_char(
    date_trunc('hour', (e.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Ljubljana')
      + floor(extract(minute FROM (e.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Ljubljana') / 15) * interval '15 minutes',
    'YYYY-MM-DD HH24:MI'
  ) AS bucket_lj,
  e.platform,
  e.name,
  CASE
    WHEN jsonb_typeof(e.properties -> 'reason') = 'string'
     AND (e.properties ->> 'reason') ~ '^[A-Za-z0-9_.:>-]{1,64}$'
    THEN e.properties ->> 'reason'
    ELSE NULL
  END AS reason,
  CASE
    WHEN jsonb_typeof(e.properties -> 'source') = 'string'
     AND (e.properties ->> 'source') ~ '^[A-Za-z0-9_.:>-]{1,64}$'
    THEN e.properties ->> 'source'
    ELSE NULL
  END AS source_slug,
  CASE
    WHEN jsonb_typeof(e.properties -> 'path') = 'string'
     AND (e.properties ->> 'path') ~ '^/[A-Za-z0-9/_.-]{0,119}$'
    THEN e.properties ->> 'path'
    ELSE NULL
  END AS path,
  CASE
    WHEN jsonb_typeof(e.properties -> 'version') = 'string'
     AND (e.properties ->> 'version') ~ '^[A-Za-z0-9_.:>-]{1,64}$'
    THEN e.properties ->> 'version'
    ELSE NULL
  END AS version,
  CASE
    WHEN jsonb_typeof(e.properties -> 'from_version') = 'string'
     AND (e.properties ->> 'from_version') ~ '^[A-Za-z0-9_.:>-]{1,64}$'
    THEN e.properties ->> 'from_version'
    ELSE NULL
  END AS from_version,
  CASE
    WHEN jsonb_typeof(e.properties -> 'direction') = 'string'
     AND (e.properties ->> 'direction') ~ '^[A-Za-z0-9_.:>-]{1,64}$'
    THEN e.properties ->> 'direction'
    ELSE NULL
  END AS direction,
  CASE
    WHEN jsonb_typeof(e.properties -> 'plan') = 'string'
     AND (e.properties ->> 'plan') IN ('free', 'pro')
    THEN e.properties ->> 'plan'
    ELSE NULL
  END AS plan,
  COALESCE(jsonb_typeof(e.properties -> 'internal') = 'string' AND (e.properties ->> 'internal') = 'true', false) AS is_internal,
  count(*)::bigint AS events,
  count(DISTINCT e.anonymous_id)::bigint AS unique_anon_ids
FROM public."Event" e
WHERE e.project_id = 'a0000000-0000-4000-8000-000000000002'
  AND e.app = 'Tacko'
  AND e.created_at >= (now() AT TIME ZONE 'UTC') - interval '14 days'
GROUP BY 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11;

REVOKE ALL ON TABLE public.analytics_tacko_event_daily FROM PUBLIC;
REVOKE ALL ON TABLE public.analytics_tacko_event_15min FROM PUBLIC;

-- The role is provisioned outside migrations. CI databases do not have it.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'analytics_ro') THEN
    GRANT SELECT ON TABLE public.analytics_tacko_event_daily TO analytics_ro;
    GRANT SELECT ON TABLE public.analytics_tacko_event_15min TO analytics_ro;
  END IF;
END $$;
