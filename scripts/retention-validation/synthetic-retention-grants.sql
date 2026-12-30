-- Synthetic ephemeral fixture only; not production grants.
CREATE ROLE retention_fixture_runtime LOGIN PASSWORD 'fixture' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
GRANT CONNECT ON DATABASE retention_fixture TO retention_fixture_runtime;
GRANT USAGE ON SCHEMA public TO retention_fixture_runtime;
GRANT SELECT ON TABLE "Organization","Project","CheckInMonitor" TO retention_fixture_runtime;
GRANT SELECT,DELETE ON TABLE "CheckIn","CheckInRun","CheckInNotice","Event","Session","ErrorOccurrence","ErrorGroup","SourceMapArtifact" TO retention_fixture_runtime;
-- SELECT FOR SHARE/UPDATE requires UPDATE privilege even though business data is not changed.
GRANT UPDATE (id) ON TABLE "Organization","Project","CheckInMonitor","CheckIn","CheckInRun","CheckInNotice","Event","Session","ErrorOccurrence","SourceMapArtifact" TO retention_fixture_runtime;
GRANT UPDATE (occurrences) ON TABLE "ErrorGroup" TO retention_fixture_runtime;
