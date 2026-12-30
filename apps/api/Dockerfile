# syntax = docker/dockerfile:1
# API image (also used by retention-cron, alert-rules-evaluator, alert-webhook-worker).
# Build context MUST be the repo root so pnpm-lock.yaml is used:
#   docker build -f apps/api/Dockerfile .
# Railway: Root Directory = empty, Builder = Dockerfile, Dockerfile path = apps/api/Dockerfile
# (RAILWAY_DOCKERFILE_PATH=apps/api/Dockerfile). Do NOT point the API at the repo-root
# Dockerfile; that one is the dashboard image.
#
# Replaces the Railpack build (root apps/api), which ran `npm install` without any
# lockfile, ignored the root pnpm.overrides and resolved versions at deploy time.

# Matches production (railway ssh api: node -v = v22.23.3, 2026-10-09).
# Matches production Railpack runtime (railway ssh api: node -v = v22.23.3, 2026-10-09).
# Runtime packages are installed from the signed Rocky Linux repositories.
# Use multi-architecture indexes to preserve native builds; compile native
# dependencies against the same ABI as the final runtime.
ARG NODE_VERSION=22.24.0
ARG NODE_IMAGE=node:22.24.0-trixie-slim@sha256:45721e27b64d8e502e2f73c1662ecc4ec1e21da6c750402cbff7b508b4e42298
FROM ${NODE_IMAGE} AS node-dist
FROM rockylinux/rockylinux:10-minimal@sha256:f819149e93579b96a7e2fb7286dae4756173de68aafcc78e7e659650c6867b7b AS runtime-base
RUN set -eux; \
    if command -v microdnf >/dev/null; then pm=microdnf; else pm=dnf; fi; \
    "$pm" -y --setopt=install_weak_deps=0 upgrade; \
    "$pm" -y --setopt=install_weak_deps=0 install ca-certificates openssl libgcc libstdc++ tzdata zlib-ng-compat; \
    for pkg in glibc glibc-common glibc-minimal-langpack; do \
      v="$(rpm -q --qf '%{VERSION}-%{RELEASE}' "$pkg")"; \
      test "$(rpm --eval "%{lua:print(rpm.vercmp('$v','2.39-147.el10_3.3'))}")" -ge 0; \
    done; \
    "$pm" clean all
COPY --from=node-dist /usr/local/bin/node /usr/local/bin/node
ARG NODE_VERSION
RUN test "$(node --version)" = "v${NODE_VERSION}" && openssl version && test -s /etc/pki/tls/certs/ca-bundle.crt
ENV SSL_CERT_FILE=/etc/pki/tls/certs/ca-bundle.crt

FROM runtime-base AS base
COPY --from=node-dist /usr/local/lib/node_modules/corepack /usr/local/lib/node_modules/corepack
RUN ln -s /usr/local/lib/node_modules/corepack/dist/corepack.js /usr/local/bin/corepack && \
    corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /repo

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml CHANGELOG.md ./
COPY apps/api apps/api
# Exact lockfile versions for the API and its workspace deps only. Fails if the
# lockfile is out of date instead of silently re-resolving.
RUN pnpm install --frozen-lockfile --filter api...
RUN pnpm --filter api build
# Copy only the production package files and dependencies into the runtime tree.
# Generate Prisma for that tree after deploy.
RUN pnpm --filter api deploy --prod /out && \
    cd /out && node node_modules/prisma/build/index.js generate

RUN case "$(uname -m)" in x86_64) target=rhel-openssl-3.0.x;; aarch64) target=linux-arm64-openssl-3.0.x;; *) echo 'Unsupported Prisma architecture'; exit 1;; esac; \
    test -n "$(find /out/node_modules -name "libquery_engine-$target.so.node" -print -quit)" && \
    test -n "$(find /out/node_modules -name "schema-engine-$target" -print -quit)"

FROM runtime-base AS runner
# Runtime excludes Node package managers and build toolchain.
RUN set -eux; ! command -v npm; ! command -v pnpm; ! command -v corepack
ENV HOME=/tmp
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=0:1000 /out /app
RUN chmod -R g+rX /app
USER 1000:1000
# Railway sets PORT (8080); the API defaults to 3001 when unset.
EXPOSE 8080
# Same as the Railpack start (`npm run start` -> node dist/index.js). Cron/worker
# services keep their own start commands, e.g. node dist/jobs/run-retention.js.
CMD ["node", "dist/index.js"]
