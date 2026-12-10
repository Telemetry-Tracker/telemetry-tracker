-- Run only against the existing Besedolov PostgreSQL DB. Provide a separate
-- LOGIN role via psql variable reader_role (not password).
BEGIN;
CREATE SCHEMA IF NOT EXISTS business_digest;
REVOKE ALL ON SCHEMA business_digest FROM PUBLIC;
CREATE OR REPLACE FUNCTION business_digest.metrics(day date) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
  WITH bounds AS (
    SELECT (day::timestamp AT TIME ZONE 'Europe/Ljubljana') AS lo,
           ((day + time '21:00') AT TIME ZONE 'Europe/Ljubljana') AS hi
  ), human AS (
    SELECT u.id, u.created_at, u.is_guest FROM public.users u
    WHERE NOT EXISTS (SELECT 1 FROM public.admin_emails a WHERE lower(trim(a.email)) = lower(trim(u.email)))
      AND NOT EXISTS (SELECT 1 FROM public.system_player_profiles p WHERE p.user_id = u.id)
      AND NOT (coalesce(lower(trim(u.email)), '') = ANY(coalesce(string_to_array(nullif(current_setting('business_digest.internal_emails', true), ''), ','), ARRAY[]::text[])))
  ), played AS (
    SELECT h.id, coalesce(jsonb_array_length(f.words), 0) AS words
    FROM human h JOIN public.user_found_words f ON f.user_id = h.id
    WHERE f.date = day AND coalesce(jsonb_array_length(f.words), 0) > 0
  )
  SELECT jsonb_build_object(
    'players', (SELECT count(DISTINCT id) FROM played),
    'words', (SELECT coalesce(sum(words), 0) FROM played),
    'registrations', (SELECT count(*) FROM human h, bounds b
      WHERE NOT coalesce(h.is_guest, false) AND h.created_at >= b.lo AND h.created_at < b.hi)
  )
$$;
ALTER FUNCTION business_digest.metrics(date) SET business_digest.internal_emails TO :'internal_emails';

REVOKE ALL ON FUNCTION business_digest.metrics(date) FROM PUBLIC;
GRANT USAGE ON SCHEMA business_digest TO :"reader_role";
GRANT EXECUTE ON FUNCTION business_digest.metrics(date) TO :"reader_role";
COMMIT;
