#!/usr/bin/env bash
set -euo pipefail

network=telemetry-release-check
dsn=postgresql://telemetry:fixture@release-db:5432/telemetry
images=(telemetry-release-api:ci telemetry-release-hosted:ci telemetry-release-selfhost:ci)
canary_paths=(apps/api/.env.release-validation apps/dashboard/.env.release-validation)
for path in "${canary_paths[@]}"; do
  test ! -e "$path"
done
tenv=$(mktemp -d)
cleanup() {
  docker rm -f release-db release-api release-hosted release-selfhost >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
  for path in "${canary_paths[@]}"; do unlink "$path" 2>/dev/null || true; done
  find "$tenv" -type f -delete
  rmdir "$tenv"
}
trap cleanup EXIT
marker=RELEASE_SYNTHETIC_DOTENV_MARKER_8EC6B0E1
for path in "${canary_paths[@]}"; do printf '%s\n' "$marker" > "$path"; done

docker build --pull --platform linux/amd64 -t "${images[0]}" -f apps/api/Dockerfile .
docker build --pull --platform linux/amd64 -t "${images[1]}" -f Dockerfile .
docker build --pull --platform linux/amd64 -t "${images[2]}" -f selfhost/dashboard.Dockerfile .

for image in "${images[@]}"; do
  test "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$image")" = linux/amd64
  docker run --rm --entrypoint /usr/local/bin/node "$image" -e '
    const assert = require("node:assert/strict");
    const { existsSync } = require("node:fs");
    assert.equal(process.getuid(), 1000);
    for (const dir of process.env.PATH.split(":")) {
      for (const tool of ["npm", "pnpm", "corepack"]) {
        assert.equal(existsSync(dir + "/" + tool), false);
      }
    }
  '
  docker save "$image" -o "$tenv/image.tar"
  python3 - "$tenv/image.tar" "$marker" <<'PY'
import json
import sys
import tarfile
from pathlib import PurePosixPath

with tarfile.open(sys.argv[1]) as archive:
    manifest = json.load(archive.extractfile("manifest.json"))
    for name in {name for image in manifest for name in image["Layers"]}:
        with tarfile.open(fileobj=archive.extractfile(name), mode="r|*") as layer:
            for entry in layer:
                path = PurePosixPath(entry.name)
                if path.name == ".env.release-validation":
                    raise SystemExit("Synthetic dotenv file found in an image layer")
                if entry.isfile() and path.parts and path.parts[0] in {"app", "repo"}:
                    if sys.argv[2].encode() in layer.extractfile(entry).read():
                        raise SystemExit("Synthetic dotenv marker found in an image layer")
PY
  unlink "$tenv/image.tar"
done

docker network create --internal "$network"
docker run -d --name release-db --network "$network" -e POSTGRES_USER=telemetry \
  -e POSTGRES_PASSWORD=fixture -e POSTGRES_DB=telemetry postgres:16-alpine
for attempt in {1..30}; do
  docker exec release-db pg_isready -U telemetry -d telemetry && break
  sleep 2
done
api_run=(docker run --rm --network "$network" -e "DATABASE_URL=$dsn" "${images[0]}")
"${api_run[@]}" node node_modules/prisma/build/index.js migrate deploy
"${api_run[@]}" node node_modules/prisma/build/index.js migrate status
docker run -d --name release-api --network "$network" -e "DATABASE_URL=$dsn" \
  -e HOST=0.0.0.0 -e PORT=3001 -e HEALTH_CHECK_DATABASE=true -e TRUST_RAILWAY_EDGE=false "${images[0]}"
for kind in hosted selfhost; do
  docker run -d --name "release-$kind" --network "$network" -e HOSTNAME=0.0.0.0 \
    -e API_URL=http://release-api:3001 "telemetry-release-$kind:ci"
done

probe() {
  local container=$1 url=$2
  for attempt in {1..30}; do
    if docker exec "$container" node -e 'fetch(process.argv[1]).then(r => { if (!r.ok) process.exitCode = 1; }).catch(() => { process.exitCode = 1; })' "$url"; then
      return 0
    fi
    sleep 2
  done
  docker logs "$container"
  return 1
}
probe release-api http://127.0.0.1:3001/health
probe release-hosted http://127.0.0.1:3000/login
probe release-selfhost http://127.0.0.1:3000/login
"${api_run[@]}" node dist/jobs/run-alert-rules-evaluator.js
"${api_run[@]}" node dist/jobs/run-alert-webhook-worker.js --once
"${api_run[@]}" node dist/jobs/run-brief-worker.js --once
"${api_run[@]}" node dist/jobs/run-retention.js --dry-run
