# Dashboard image — build context must be repo root (packages/, pnpm workspace, root eslint.config.mjs).
# Railway dashboard service: Root Directory = empty, Build → Dockerfile path = this file. Do not use for API.
# syntax = docker/dockerfile:1

ARG NODE_VERSION=20
FROM node:${NODE_VERSION}-trixie-slim AS base

WORKDIR /app

# Pin pnpm 9 (matches CI / lockfile v9). pnpm 11+ requires Node 22+ and breaks on node:20-slim.
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate

FROM base AS build

RUN apt-get update -qq && \
    apt-get install --no-install-recommends -y python-is-python3 build-essential pkg-config && \
    rm -rf /var/lib/apt/lists/*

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

FROM debian:trixie-slim AS runner
# Copy Node alone. Build-time package managers and their dependencies stay in the builder.
COPY --from=base /usr/local/bin/node /usr/local/bin/node
RUN apt-get update -qq && apt-get upgrade -y && \
    apt-get install --no-install-recommends -y ca-certificates libstdc++6 && \
    groupadd --gid 1000 node && useradd --uid 1000 --gid node --create-home node && \
    rm -rf /var/lib/apt/lists/*


ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000

WORKDIR /app

# Only the traced standalone server (includes the node_modules it needs, sharp included),
# static assets and public files. No reinstall in this stage (see v1.17.7 incident note
# in git history): everything comes from the build stage.
COPY --from=build --chown=node:node /app/apps/dashboard/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/dashboard/.next/static ./apps/dashboard/.next/static
COPY --from=build --chown=node:node /app/apps/dashboard/public ./apps/dashboard/public
# lib/changelog.ts reads CHANGELOG.md at runtime relative to cwd (apps/dashboard -> ../../).
COPY --from=build --chown=node:node /app/CHANGELOG.md ./CHANGELOG.md

USER node

EXPOSE 3000

# Railway injects PORT; server.js honours PORT and HOSTNAME.
CMD ["node", "apps/dashboard/server.js"]
