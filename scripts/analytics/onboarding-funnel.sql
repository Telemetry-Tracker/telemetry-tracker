-- Aggregate-only read-only psql report. Pass reviewed arrays; email/project exclusions stay private.
BEGIN READ ONLY;
WITH accounts AS (
  SELECT u.id, u.created_at,
    CASE WHEN lower(u.email) = ANY (:'internal_accounts'::text[])
        OR split_part(lower(u.email), '@', 2) = ANY (:'internal_domains'::text[]) THEN 'internal'
      WHEN split_part(lower(u.email), '@', 2) ~ '(^|[.])(example[.](com|org|net)|invalid|test|localhost)$'
        OR lower(u.email) = ANY (:'test_accounts'::text[]) THEN 'test'
      WHEN split_part(lower(u.email), '@', 2) = ANY (:'disposable_domains'::text[]) THEN 'disposable'
      ELSE 'other_external' END AS cohort,
    CASE u.signup_invited WHEN true THEN 'invited' WHEN false THEN 'self_serve'
      ELSE 'historical_unknown' END AS channel
  FROM "User" u WHERE u.created_at >= :'from_utc'::timestamp AND u.created_at < :'to_utc'::timestamp
), owned_projects AS (
  SELECT DISTINCT a.id AS account_id, p.id, p.first_event_at, p.created_at
  FROM accounts a
  JOIN "OrganizationMembership" m ON m.user_id = a.id AND m.role = 'OWNER'
  JOIN "Organization" o ON o.id = m.organization_id AND o.deleted_at IS NULL
  JOIN "Project" p ON p.organization_id = o.id AND p.deleted_at IS NULL
  WHERE o.created_at >= a.created_at AND p.created_at >= a.created_at
    AND NOT (p.id = ANY (:'excluded_projects'::text[]))
), milestones AS (
  SELECT a.cohort, a.channel, a.id, a.created_at,
    EXISTS (SELECT 1 FROM "OrganizationMembership" m JOIN "Organization" o ON o.id=m.organization_id
      WHERE m.user_id=a.id AND m.role='OWNER' AND o.deleted_at IS NULL AND o.created_at>=a.created_at) AS has_org,
    EXISTS (SELECT 1 FROM owned_projects p WHERE p.account_id=a.id) AS has_project,
    EXISTS (SELECT 1 FROM owned_projects p JOIN "ProjectApp" x ON x.project_id=p.id
      WHERE p.account_id=a.id AND x.deleted_at IS NULL AND x.framework IS NOT NULL) AS has_registered_app,
    EXISTS (SELECT 1 FROM owned_projects p JOIN "ApiKey" k ON k.project_id=p.id
      WHERE p.account_id=a.id AND k.source_map_upload=false) AS has_ingest_key,
    EXISTS (SELECT 1 FROM owned_projects p WHERE p.account_id=a.id AND p.first_event_at IS NOT NULL) AS has_receipt,
    EXISTS (SELECT 1 FROM owned_projects p JOIN "Event" e ON e.project_id=p.id
      WHERE p.account_id=a.id AND e.name='app_connected') AS has_setup_event,
    EXISTS (SELECT 1 FROM owned_projects p JOIN "Event" e ON e.project_id=p.id
      WHERE p.account_id=a.id AND e.created_at >= a.created_at
        AND e.created_at < a.created_at + interval '24 hours' AND e.name <> 'app_connected'
        AND lower(e.environment) NOT IN ('test','testing','qa','dev','development','local','preview','stage','staging','sandbox','demo')) AS has_non_test_24h
  FROM accounts a WHERE a.cohort NOT IN ('internal','test')
)
SELECT cohort, channel, count(*) AS registrations,
  count(*) FILTER (WHERE has_org) AS owned_org,
  count(*) FILTER (WHERE has_project) AS owned_project,
  count(*) FILTER (WHERE has_registered_app) AS app_with_framework,
  count(*) FILTER (WHERE has_ingest_key) AS created_ingest_key,
  count(*) FILTER (WHERE has_receipt) AS any_receipt,
  count(*) FILTER (WHERE has_setup_event) AS explicit_setup_event,
  count(*) FILTER (WHERE created_at < (now() AT TIME ZONE 'UTC') - interval '24 hours') AS eligible_24h,
  count(*) FILTER (WHERE created_at < (now() AT TIME ZONE 'UTC') - interval '24 hours' AND has_non_test_24h) AS known_nontest_event_24h
FROM milestones GROUP BY cohort, channel ORDER BY cohort, channel;

WITH classified AS (
  SELECT u.id,
    CASE WHEN split_part(lower(u.email),'@',2) = ANY (:'disposable_domains'::text[]) THEN 'disposable' ELSE 'other_external' END AS cohort,
    CASE u.signup_invited WHEN true THEN 'invited' WHEN false THEN 'self_serve' ELSE 'historical_unknown' END AS channel
  FROM "User" u
  WHERE u.created_at >= :'from_utc'::timestamp AND u.created_at < :'to_utc'::timestamp
    AND NOT (lower(u.email) = ANY (:'internal_accounts'::text[] || :'test_accounts'::text[]))
    AND NOT (split_part(lower(u.email),'@',2) = ANY (:'internal_domains'::text[]))
    AND split_part(lower(u.email),'@',2) !~ '(^|[.])(example[.](com|org|net)|invalid|test|localhost)$'
)
SELECT c.cohort, c.channel, s.step, count(DISTINCT c.id) AS observed_accounts
FROM classified c JOIN "OnboardingStep" s ON s.user_id=c.id
WHERE NOT (s.project_id = ANY (:'excluded_projects'::text[]))
GROUP BY c.cohort, c.channel, s.step ORDER BY c.cohort, c.channel, s.step;
ROLLBACK;
