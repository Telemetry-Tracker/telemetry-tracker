-- Run only against the existing unjica-art database. Provision a separate
-- LOGIN role first; pass its name as psql variable reader_role (not password).
BEGIN;
CREATE SCHEMA IF NOT EXISTS business_digest;
REVOKE ALL ON SCHEMA business_digest FROM PUBLIC;
CREATE OR REPLACE FUNCTION business_digest.metrics(day date) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
  WITH bounds AS (
    SELECT ((day - 1 + time '21:00') AT TIME ZONE 'Europe/Ljubljana') AT TIME ZONE 'UTC' AS lo,
           ((day + time '21:00') AT TIME ZONE 'Europe/Ljubljana') AT TIME ZONE 'UTC' AS hi
  )
  SELECT jsonb_build_object(
    'signups', (SELECT count(*) FROM public.subscribers s, bounds b
      WHERE s."createdAt" >= b.lo AND s."createdAt" < b.hi
      AND NOT (lower(trim(s.email)) = ANY(coalesce(string_to_array(nullif(current_setting('business_digest.internal_emails', true), ''), ','), ARRAY[]::text[])))),
    'active', (SELECT count(*) FROM public.subscribers s, bounds b
      WHERE s."createdAt" < b.hi AND (s."unsubscribedAt" IS NULL OR s."unsubscribedAt" >= b.hi)
      AND NOT (lower(trim(s.email)) = ANY(coalesce(string_to_array(nullif(current_setting('business_digest.internal_emails', true), ''), ','), ARRAY[]::text[])))),
    'editions', (SELECT count(*) FROM public.newsletter_sends n, bounds b
      WHERE n."sentAt" >= b.lo AND n."sentAt" < b.hi AND n.status = 'sent' AND n."recipientCount" > 0)
  )
$$;
ALTER FUNCTION business_digest.metrics(date) SET business_digest.internal_emails TO :'internal_emails';

REVOKE ALL ON FUNCTION business_digest.metrics(date) FROM PUBLIC;
GRANT USAGE ON SCHEMA business_digest TO :"reader_role";
GRANT EXECUTE ON FUNCTION business_digest.metrics(date) TO :"reader_role";
COMMIT;
