#!/usr/bin/env bash
set -euo pipefail
# CI fixture only. No external service access, registry pushes, deployment or artifacts uploaded.
[[ ${GITHUB_ACTIONS:-} = true && ${RUNNER_OS:-} = Linux && ${RUNNER_ARCH:-} = X64 ]] || { echo 'Requires isolated GitHub Linux runner';exit 1; }
root=$(git rev-parse --show-toplevel);cd "$root"
name="retention-ci-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
[[ "$name" =~ ^retention-ci-[0-9]+-[0-9]+$ ]]
img="$name:local"; net="$name-net"; db="$name-db"
cleanup(){ docker rm -f "$db" >/dev/null 2>&1 || true;docker network rm "$net" >/dev/null 2>&1||true; }
trap cleanup EXIT;trap 'exit 143' TERM
# Use a context built only from the public checked-out git tree, not the runner's files.
ctx=$(mktemp -d); trap 'cleanup; rm -rf "$ctx"' EXIT
git archive HEAD | tar -xf - -C "$ctx"
docker build --platform linux/amd64 --label org.opencontainers.image.revision="$(git rev-parse HEAD)" -t "$img" -f "$ctx/scripts/retention-validation/retention-runtime.Dockerfile" "$ctx"
[[ $(docker image inspect "$img" --format '{{.Os}}/{{.Architecture}} {{.Config.User}}') = 'linux/amd64 1000:1000' ]]
docker run --rm --network none "$img" node -e 'const a=require("node:assert/strict");a.equal(process.getuid(),1000);a.equal(process.version,"v22.24.0")'
docker network create --internal "$net" >/dev/null
docker run -d --name "$db" --network "$net" --network-alias fixture-db -e POSTGRES_USER=fixture -e POSTGRES_PASSWORD=fixture -e POSTGRES_DB=retention_fixture postgres:16-alpine >/dev/null
for i in {1..60};do if docker exec "$db" pg_isready -U fixture -d retention_fixture >/dev/null 2>&1;then break;fi;sleep 1;done
docker exec "$db" pg_isready -U fixture -d retention_fixture >/dev/null
owner='postgresql://fixture:fixture@fixture-db:5432/retention_fixture?schema=public'; runtime='postgresql://retention_fixture_runtime:fixture@fixture-db:5432/retention_fixture?schema=public'
run=(docker run --rm --pull never --network "$net" --memory 1g --cpus 1)
p(){ docker exec -i "$db" psql -X -v ON_ERROR_STOP=1 -U fixture -d retention_fixture "$@"; }
"${run[@]}" -e DATABASE_URL="$owner" "$img" node node_modules/prisma/build/index.js migrate deploy >/dev/null
"${run[@]}" -i -e DATABASE_URL="$owner" "$img" node < scripts/retention-validation/synthetic-retention.cjs
p < scripts/retention-validation/synthetic-retention-grants.sql >/dev/null
count(){ p -Atc 'SELECT count(*) FROM "Event"'; }
[[ $(count) = 1802 ]]
for mode in dryrun live repeat; do
 args=(); [[ "$mode" = dryrun ]] && args=(--dry-run)
 "${run[@]}" -e DATABASE_URL="$runtime" "$img" node dist/jobs/run-retention.js "${args[@]}" > "$ctx/$mode.json"
 if [[ "$mode" = dryrun ]];then [[ $(count) = 1802 ]];else [[ $(count) = 2 ]];fi
done
p -At <<'SQL' > "$ctx/survivors.txt"
SELECT id FROM "Event" ORDER BY id;
SELECT id FROM "Session";
SELECT fingerprint||':'||occurrences FROM "ErrorGroup";
SELECT count(*) FROM "CheckIn";
SELECT count(*) FROM "CheckInRun";
SELECT id FROM "CheckInNotice";
SELECT release FROM "SourceMapArtifact";
SQL
python3 - "$ctx" <<'PY'
import json,pathlib,sys
p=pathlib.Path(sys.argv[1]);want={'eventsDeleted':1800,'sessionsDeleted':1,'errorOccurrencesDeleted':10,'errorGroupsDeleted':1,'sourceMapsDeleted':1}
for mode in ['dryrun','live','repeat']:
 j=json.loads((p/(mode+'.json')).read_text());assert j['ok'] and j['projectsFailed']==0 and j['projectsProcessed']>=2
 for key,n in want.items():assert j[key]==(0 if mode=='repeat' else n)
assert (p/'survivors.txt').read_text().splitlines()==['safe-new','safe-tenant','safe-session','active:2','1000','0','qa-pending','active']
print('PASS synthetic retention dry-run, bounded live sweep, repeat, survivor checks')
PY
# The image stays local to this ephemeral runner. Trivy workflow step may scan it.
printf 'image=%s\n' "$img" >> "$GITHUB_OUTPUT"
