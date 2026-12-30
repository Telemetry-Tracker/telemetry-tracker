# Dashboard image — build context must be repo root (packages/, pnpm workspace, root eslint.config.mjs).
# Railway dashboard service: Root Directory = empty, Build → Dockerfile path = this file. Do not use for API.
# syntax = docker/dockerfile:1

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

FROM base AS build
WORKDIR /app
RUN set -eux; \
    if command -v microdnf >/dev/null; then pm=microdnf; else pm=dnf; fi; \
    "$pm" -y --setopt=install_weak_deps=0 install python3 gcc gcc-c++ make pkgconf-pkg-config; \
    "$pm" clean all

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/dashboard/package.json apps/dashboard/package.json
COPY packages/telemetry-core/package.json packages/telemetry-core/package.json
COPY packages/telemetry-next/package.json packages/telemetry-next/package.json

RUN pnpm install --frozen-lockfile

COPY apps/dashboard apps/dashboard
COPY packages/telemetry-core packages/telemetry-core
COPY packages/telemetry-next packages/telemetry-next
COPY CHANGELOG.md CHANGELOG.md
COPY eslint.config.mjs ./eslint.config.mjs

# Next.js inlines NEXT_PUBLIC_* into the bundle at `next build`, and Railway only passes
# service variables into a Dockerfile build when they are declared as ARG. Keep this list
# in sync with every NEXT_PUBLIC_* the dashboard code reads (see DEPLOYMENT.md).
# Unset ARG → empty string → same as unset (feature off / default). These are
# browser-exposed by design: never add secrets here (no SENTRY_AUTH_TOKEN, R2_*, etc.).
# Changing any of them requires a rebuild, not a cached-image redeploy.
ARG NEXT_PUBLIC_AFFILIATES_ENABLED
ARG NEXT_PUBLIC_AFFILIATE_PROGRAM_PUBLIC
ARG NEXT_PUBLIC_DASHBOARD_DEBUG
ARG NEXT_PUBLIC_GA_MEASUREMENT_ID
ARG NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
ARG NEXT_PUBLIC_SENTRY_DSN
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_TELEMETRY_API_KEY
ARG NEXT_PUBLIC_TELEMETRY_APP
ARG NEXT_PUBLIC_TELEMETRY_INGEST_URL
ARG NEXT_PUBLIC_TELEMETRY_PUBLIC_DASHBOARD
ENV NEXT_PUBLIC_AFFILIATES_ENABLED=$NEXT_PUBLIC_AFFILIATES_ENABLED \
    NEXT_PUBLIC_AFFILIATE_PROGRAM_PUBLIC=$NEXT_PUBLIC_AFFILIATE_PROGRAM_PUBLIC \
    NEXT_PUBLIC_DASHBOARD_DEBUG=$NEXT_PUBLIC_DASHBOARD_DEBUG \
    NEXT_PUBLIC_GA_MEASUREMENT_ID=$NEXT_PUBLIC_GA_MEASUREMENT_ID \
    NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION=$NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION \
    NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN \
    NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_TELEMETRY_API_KEY=$NEXT_PUBLIC_TELEMETRY_API_KEY \
    NEXT_PUBLIC_TELEMETRY_APP=$NEXT_PUBLIC_TELEMETRY_APP \
    NEXT_PUBLIC_TELEMETRY_INGEST_URL=$NEXT_PUBLIC_TELEMETRY_INGEST_URL \
    NEXT_PUBLIC_TELEMETRY_PUBLIC_DASHBOARD=$NEXT_PUBLIC_TELEMETRY_PUBLIC_DASHBOARD

# Rebuild workspace packages so dashboard never relies on incomplete committed dist.
# `.next/cache` is the build-time webpack cache (~1.2 GB measured on v1.22.6); `next start`
# does not read it, and recreates the directory for runtime caches when needed.
# Standalone output (same switch selfhost/dashboard.Dockerfile uses): the runner below
# ships only .next/standalone + static + public instead of the whole workspace.
ENV NEXT_OUTPUT=standalone \
    NEXT_TELEMETRY_DISABLED=1

RUN pnpm --filter @telemetry-tracker/core build && \
    pnpm --filter @telemetry-tracker/next build && \
    pnpm --filter dashboard build && \
    rm -rf apps/dashboard/.next/cache

FROM runtime-base AS runner
# Runtime excludes Node package managers and build toolchain.
RUN set -eux; ! command -v npm; ! command -v pnpm; ! command -v corepack
ENV HOME=/tmp
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000

WORKDIR /app

# Only the traced standalone server (includes the node_modules it needs, sharp included),
# static assets and public files. No reinstall in this stage (see v1.17.7 incident note
# in git history): everything comes from the build stage.
COPY --from=build --chown=1000:1000 /app/apps/dashboard/.next/standalone ./
COPY --from=build --chown=1000:1000 /app/apps/dashboard/.next/static ./apps/dashboard/.next/static
COPY --from=build --chown=1000:1000 /app/apps/dashboard/public ./apps/dashboard/public
# lib/changelog.ts reads CHANGELOG.md at runtime relative to cwd (apps/dashboard -> ../../).
COPY --from=build --chown=1000:1000 /app/CHANGELOG.md ./CHANGELOG.md

USER 1000:1000
# Verify traced Sharp native dependency can load and perform a real transform.
RUN node -e 'const p=require("node:path"); const q=require("node:module").createRequire(p.resolve("apps/dashboard/server.js")); require("node:module").createRequire(q.resolve("next/package.json"))("sharp")(Buffer.from("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"4\" height=\"4\"><rect width=\"4\" height=\"4\" fill=\"red\"/></svg>")).resize(2,2).png().toBuffer().then(b=>{if(b.length<8 || b.toString("hex",0,8)!=="89504e470d0a1a0a") throw Error("Sharp validation failed")}).catch(e=>{console.error(e);process.exitCode=1})'

EXPOSE 3000

# Railway injects PORT; server.js honours PORT and HOSTNAME.
CMD ["node", "apps/dashboard/server.js"]
