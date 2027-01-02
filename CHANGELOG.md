# Changelog

All notable changes to the **Telemetry Tracker platform** (API + dashboard) are documented here.

Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).  
App releases use semver tags on `main` (`v1.0.0`, `v1.1.0`, …). SDK packages (`@telemetry-tracker/*`) version independently on npm.

Contributors: add user-facing changes under **[Unreleased]** in your PR to `develop`. Maintainers finalize the version section when promoting a milestone to `main`. See [docs/RELEASE.md](docs/RELEASE.md).

---

## [Unreleased]

### Changed

- **Expo EAS Update source maps page** (/error-tracking/react-native/expo-source-maps): shorter `<title>` without the brand suffix (78 → 58 chars), rewritten meta description, FAQPage JSON-LD generated from the same FAQ data as the visible FAQ (5 questions), and the EAS Observe comparison updated with Expo's documented source-map uploads for EAS Build (`uploadSourceMaps: true`, EAS CLI ≥ 22.0.0) and EAS Update (`eas update --upload-source-maps`, EAS CLI ≥ 24.9.0). "Last updated" 2026-12. ([#1055](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/1055))
- **Session retention**: prune stale open sessions (`ended_at = null`) whose session start time (`started_at`, not last activity) is older than `retentionDays + 7` days while retaining open sessions started within the window. ([#69](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/69))

### Fixed

- **`@telemetry-tracker/next` 1.3.4 (unpublished)**: `TelemetryProvider` no longer shuts the SDK down when it unmounts, so render crashes that show Next.js's "This page couldn't load" screen are reported. Apps that unmount the provider to stop tracking must now call `shutdown()`; the dashboard does this when you leave `/dashboard`. `/docs/nextjs` and `/monitoring/nextjs` recommend `instrumentation-client.ts` on Next.js 15.3+. ([#932](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/932))
- **Dashboard tables**: column headers now have `scope="col"` so screen readers can link them to their cells. ([#368])

---

## [1.22.42] - 2026-12-11

### Changed

- **Next.js error tracking page** (/error-tracking/nextjs): new section "instrumentation-client.ts not running? Check these" (Next.js 15.3+, root vs `src/` and which copy wins, monorepo location, `pageExtensions` naming, browser vs terminal console, synchronous `init()`), plus how to confirm the SDK started (`window.__telemetry_initialized`, `/ingest/session` request, missing-API-key warning); checked on Next.js 16.0.10 and 16.5.1. One new FAQ (visible FAQ matches FAQPage JSON-LD, 6 questions). ([#995](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/995))

### Added

- **Aggregated read-only views for the Tacko app** (`analytics_tacko_event_daily`, `analytics_tacko_event_15min`): daily and 15-minute counts by event, platform, reason (install/update), source, path, version, previous version, direction and plan, plus a count of distinct anonymous IDs. Owner-rights barrier views, so `analytics_ro` gets counts without SELECT on `Event.properties` or `Event.anonymous_id`; property values are re-validated in SQL. Migration `20261214100000_analytics_tacko_event_views` grants SELECT only when the `analytics_ro` role exists. Rollback: `DROP VIEW public.analytics_tacko_event_15min, public.analytics_tacko_event_daily;`.

---

## [1.22.41] - 2026-12-05

### Changed

- **Next.js Server Components render error page** (/error-tracking/nextjs/server-components-render-error): new section for people who see Minified React error #441 in an app they use (what it means, what they can check, what to send the developer), with an Open Higgsfield "Generation failed" subsection checked against its source; the "different digest" FAQ is now shown on the page as well as in FAQPage JSON-LD, plus an app-user FAQ (7 questions); meta description adds the app-user angle. ([#982](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/982))

---

## [1.22.40] - 2026-11-20

### Changed

- **React Native error tracking page** (/error-tracking/react-native): table of which errors SDK 1.3.x reports on its own and which you add (error boundaries, unhandled promise rejections, native crashes), error-boundary and async `trackError` examples, fatal/offline delivery behaviour, Hermes source-map pointer, 6-question FAQ (FAQPage JSON-LD), new title and meta description. Checked against the SDK source and the published npm packages. ([#978](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/978))

---

## [1.22.39] - 2026-11-17

### Fixed

- **Self-hosted error tracking page**: the air-gapped checklist intro now names its two exceptions (source-map plugin default upload target, image build) instead of saying nothing connects out. ([#971](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/971))

---

## [1.22.38] - 2026-11-17

### Changed

- **Self-hosted error tracking page** (/self-hosted-error-tracking): air-gapped and data-residency checklist of what connects out (checked against the source), offline install with `docker save` / `docker load` and `docker compose up --no-build`, limits (Resend email, HTTPS-only webhooks with SSRF guard, background jobs), short comparison with Sentry self-hosted, 4-question FAQ (FAQPage JSON-LD), new title and meta description. ([#971](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/971))

---

## [1.22.37] - 2026-11-16

### Changed

- **Next.js Server Components render error guide** (/error-tracking/nextjs/server-components-render-error): new section on why a digest does not match your logs (digest = hash of message + stack; tested on Next.js 16.4.6), reproduced missing-env-var and missing-record causes in the usual-suspects table, corrected the `window is not defined` fix (`ssr: false` only from a Client Component), new FAQ on changing digests (FAQPage JSON-LD), tidier intro. ([#964](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/964))

---

## [1.22.36] - 2026-11-13

### Changed

- **Next.js error tracking guide** (/error-tracking/nextjs): setup now initializes the SDK in `instrumentation-client.ts` (Next.js 15.3+) with `TelemetryProvider` as the fallback for older versions and its 1.3.3 limitation stated (#932); new coverage table of which Next.js errors are reported; reporting errors caught by `error.tsx` and `global-error.tsx` (digest split with `onRequestError`); 5-question FAQ with FAQPage JSON-LD; updated HowTo steps, title and meta description. ([#960](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/960))

---

## [1.22.35] - 2026-11-12

### Changed

- **React error tracking guide** (/error-tracking/react): new sections on which React errors `@telemetry-tracker/core` reports automatically (coverage table), reporting error-boundary-caught errors (React 19 `createRoot` `onCaughtError`, React 18 `componentDidCatch`, `react-error-boundary` `onError`), Vite source maps with `@telemetry-tracker/vite-plugin`, limits, and a 5-question FAQ with FAQPage JSON-LD; new title and meta description. ([#956](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/956))

---

## [1.22.34] - 2026-11-11

### Changed

- **Sentry alternative page** (/sentry-alternative): new “Sentry alternative for React apps” section — what `@telemetry-tracker/core` captures automatically, reporting error-boundary-caught errors (React 19 `onCaughtError`, React 18 `componentDidCatch`), Vite source maps, and what is not included (replay, distributed tracing, Sentry SDK compatibility); meta description mentions React apps. ([#952](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/952))

---

## [1.22.33] - 2026-11-09

### Fixed

- **Connect application resume UX** — Overview “Connect application” resumes the selected app’s existing setup (name/framework preserved) instead of restarting create; empty states distinguish never-telemetry (“Finish setting up…”) from a quiet time window via `first_event_at`; Next.js SDK steps are install → env → init → verify with an expandable full example; verification auto-detects the first event with waiting/success/timeout/error and stops polling after leave. ([#949](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/949))

---

## [1.22.32] - 2026-11-09

### Added

- **Connect application flow** — register SDK apps on a project before telemetry arrives (`ProjectApp` registry), with framework-specific setup, API key step, and first-event detection. Apps still auto-appear from ingest. APP dropdown and overview empty states link to `/dashboard/apps/connect`. Human-readable API key limit errors. ([#946](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/946))

Migration: `20261109160000_project_app_registry` (additive; backfills from existing Event/Session/ErrorGroup apps).

---

## [1.22.31] - 2026-11-09

### Fixed

- **Dependabot Medium dependency patches** — upgrade Vitest / `@vitest/mocker` to 4.1.12 across the monorepo (path traversal + mock registration), and pin `minimatch@>=7` to ≥11.0.1 via pnpm overrides (globparts DoS). Node engines raised to `>=20` for Vitest 4. Remaining minimatch 3.x/5.x (eslint) are outside the vulnerable range. ([#943](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/943))

---

## [1.22.30] - 2026-11-09

### Fixed

- **Dependabot Critical/High dependency patches** — bump `next` to 15.5.28 (Image Optimization RCE + App Router Server Actions DoS), `@sentry/nextjs` to ≥10.75.2 (tunnel middleware bypass), `vite` to 7.3.7, `fastify` to ≥5.12.6, plus pnpm overrides for `body-parser`, `multer`, `qs`, `image-size`, `fast-uri`, `postcss-selector-parser`, and `glob`. Zod 3.x left unchanged (advisory CVE rejected; no 3.x patch; Fastify body limits apply). `deepmerge-ts` 8.x deferred (Prisma pins 7.x; CLI-only path). ([#939](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/939))

---

## [1.22.29] - 2026-11-09

### Fixed

- **API security headers** — responses now set `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy` (camera/microphone/geolocation disabled), and `X-Permitted-Cross-Domain-Policies: none`. ([#934](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/934))
- **Stripe webhook rate limiting** — `POST /webhooks/stripe` is IP rate-limited (default **3000**/min via `RATE_LIMIT_STRIPE_WEBHOOK_MAX`) so unsigned abuse is bounded without blocking legitimate Stripe bursts/retries. ([#934](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/934))

No migrations. Optional env: `RATE_LIMIT_STRIPE_WEBHOOK_MAX`.

---

## [1.22.28] - 2026-11-09

### Fixed

- **Session list no longer returns bearer secrets** — `GET /api/auth/sessions` and `DELETE /api/auth/sessions/:id` now use opaque `UserSession.public_id` values. The cookie/`Authorization` secret remains `UserSession.id` and is not listed. Existing sessions keep working (migration only adds `public_id`). ([#933](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/933))
- **Dashboard bootstrap debug no longer logs raw session ids** — coalesce/debug logs record `hasSession` / scope flags only.

Migration: `20261109140000_user_session_public_id` (additive; does not invalidate active sessions).

---

## [1.22.27] - 2026-11-04

### Fixed

- **Vue and Nuxt component errors reported** — `@telemetry-tracker/core` 1.6.0 adds `installVueErrorHandler(app)`, which reports errors Vue catches in render functions, hooks, watchers and (async) event handlers via `app.config.errorHandler`, chaining any existing handler. The Vue and Nuxt guides now install it. (Closes [#919](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/919))
- **Nuxt guide paths for Nuxt 4** — the Nuxt guide and examples now use `app/plugins/` and `app/middleware/` (Nuxt 4 ignores the root folders), with the Nuxt 3 root paths noted, and `import.meta.dev` instead of the deprecated `process.dev`. (Closes [#922](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/922))
- **NestJS controller exceptions reported** — `@telemetry-tracker/node` 1.5.0 adds `TelemetryInterceptor` (global interceptor that reports controller/provider exceptions and rethrows them, so Nest's responses are unchanged; 4xx HTTP exceptions skipped by default) and `captureNestException()` for custom filters. The NestJS guide now registers it. (Closes [#920](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/920))
- **Request URL in Nest/Express middleware** — `$request.url` now uses `req.originalUrl` (falling back to `req.url`), so Nest middleware and mounted Express routers no longer record every request as `/`. (Closes [#921](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/921))

SDKs: `@telemetry-tracker/core` 1.6.0 and `@telemetry-tracker/node` 1.5.0 (backward compatible, opt-in). API/dashboard: docs only. No migrations, no new env vars.

---

## [1.22.26] - 2026-11-04

### Changed

- **Node.js error tracking guide** — `/error-tracking/nodejs` now covers which Node.js failures are reported (uncaught exceptions, unhandled rejections, Express route errors, handled errors, cron jobs), how crash flushing works, environment/release/user context, `withCheckIn`, `flush()` for scripts, limits and an FAQ with FAQPage JSON-LD. Marketing content only. ([#924](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/924), Closes [#923](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/923))
- **Dashboard runtime image** — standalone Next.js build and a slimmer runtime image (already on `main` since 2026-10-31, now tagged). ([#910](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/910))

---

## [1.22.25] - 2026-10-30

### Fixed

- **Ingest string truncation on UTF-8 boundaries** — the 16 KiB per-field truncation added in 1.22.23 now cuts strings on a UTF-8 character boundary with a bounded backtrack, so multi-byte text (accents, CJK, emoji) longer than 16 KiB is truncated correctly. ([#907](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/907), Refs [#906](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/906))

---

## [1.22.24] - 2026-10-30

### Fixed

- **GA4 page_referrer sanitized** — `page_referrer` (GA `dr`) now gets the same sensitive-param stripping as `page_location` on config and every page_view, so a full reload or link from e.g. `/reset?token=…` no longer sends the token, email or code to GA.

---

## [1.22.23] - 2026-10-30

### Fixed

- **Bounded PII scrubbing cost on ingest** — the email pattern used by PII scrubbing (API and `@telemetry-tracker/core`) now uses bounded quantifiers so matching stays linear in input length; free-text fields and string values (error `message`, `stack`, `context`, event `properties`, at any depth) are truncated to 16 KiB before scrubbing and storage; slow scrubs log a throttled duration warning. ([#897](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/897), Refs [#896](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/896))

### Changed

- `@telemetry-tracker/core` 1.5.3 (not yet published) also includes the bounded email pattern.

---

## [1.22.22] - 2026-10-30

### Fixed

- **GA4 page views on client navigation** — the marketing site now configures GA4 with `send_page_view: false` and sends exactly one explicit `page_view` per route (current `page_location`, `page_path`, `page_title`), including the first in-site navigation. Previously in-app navigations sent no page view or one attributed to the previous URL. `page_title` is read after the new route's title is applied (waits up to 1 s), and sensitive query params (token, code, state, invite, reset, email, password, key/secret, otp, signature, session, auth, …) plus `key=value` URL fragments are stripped from `page_location` before it reaches GA.
- **Cookie consent can be withdrawn** — a persistent **Cookie settings** control (footer and `/cookies`) reopens the banner after Accept. Reject / withdrawal immediately sets `ga-disable-<id>`, sends `consent update analytics_storage: denied`, and deletes `_ga` / `_ga_*` cookies without a reload.
- **QA visits tagged as internal in GA4** — visits with `?qa=1`, `utm_source=qa…` or a `TackoQA` user agent (remembered with a first-party `qa=1` cookie for 30 days, set only after Accept) send `traffic_type=internal` on the GA4 config and every `page_view`, same rules as tacko.io. Listed in the cookie policy. Withdrawing consent also deletes the `qa` cookie and the tab's `tt-qa` session flag.

---

## [1.22.21] - 2026-10-28

### Fixed

- **Stale identity overwrite (TT-031 follow-up)** — Added `identity_updated_at` timestamp to Session table and ingest logic to prevent delayed SDK requests from overwriting fresher identity data. Server only updates `user_id` / `user_email` when BOTH stored and incoming requests have timestamps AND the incoming timestamp is newer. Requests without `identity_updated_at` continue using #887 behavior (new non-null wins). SDK 1.5.3+ sends `identity_updated_at` when calling `identify()`. **Old SDKs (1.3.1) remain affected until apps upgrade** — stale init requests can still overwrite correct identity. Client timestamps are clamped to server time and bounded by `started_at`. Core `init()` now clears stale identity from previous sessions while preserving identity set via identify-before-init pattern. ([#890](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/890), Refs [#886](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/886))

### Changed

- **SDK version bumps:**
  - `@telemetry-tracker/core` → 1.5.3: Added `identity_updated_at` field in session payloads; `init()` clears stale identity from previous sessions while supporting identify-before-init
  - `@telemetry-tracker/react-native` → 1.3.2: Inherits core 1.5.3 fix

---

## [1.22.20] - 2026-10-28

### Fixed

- **Duplicate session race condition (TT-031)** — POST `/ingest/session` now uses atomic upsert with a unique constraint on `(project_id, session_id, app)` instead of check-then-create, preventing duplicate session rows when `init()` and `identify()` are called concurrently (common with React Native SDK 1.3.1). Migration safely dedupes existing duplicates ([#887](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/887), Refs [#886](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/886))

---

## [1.22.19] - 2026-10-27

### Fixed

- **Abandoned checkout upgrade CTAs (TT-030)** — Organization settings now treats only live/unpaid Stripe subscription statuses (`active`, `trialing`, `past_due`, `incomplete`, `unpaid`) as having a subscription, so FREE orgs that opened Checkout and left see "Upgrade to" and open Checkout again instead of an empty Customer Portal ([#883](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/883), Refs [#882](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/882))

---

## [1.22.18] - 2026-10-27

### Fixed

- **Duplicate subscription / plan-change guard** — Checkout is blocked when an org already has a live or unpaid Stripe subscription (`active`, `trialing`, `past_due`, `incomplete`, `unpaid`); same-tier returns `ALREADY_ON_PLAN`, other tiers return `USE_BILLING_PORTAL`. Billing UI routes existing subscribers to the Customer Portal (plan switches enabled for Pro ↔ Business) and keeps first-time Checkout (including abandoned-checkout customers without a subscription); invite precedence and non-owner permission coverage added in integration tests ([#879](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/879))

---

## [1.22.17] - 2026-10-27

### Fixed

- **Paid signup plan intent** — new users registering from Start with Pro/Business go to organization settings with `?plan=` preserved, then after creating an org to Billing Checkout; no-org billing copy and org-settings link no longer drop the plan ([#876](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/876), [#875](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/875))

---

## [1.22.16] - 2026-10-27

### Changed

- **Pricing CTAs** — Pro and Business buttons now say "Start with Pro" / "Start with Business" (or "Upgrade to …" when signed in) and carry a `?plan=` intent through register/login into the existing Stripe Checkout path on Billing; Free and Custom unchanged ([#872](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/872))

---

## [1.22.15] - 2026-10-26

### Added

- **Vercel cron jobs guide** — new marketing page at `/monitoring/nextjs/vercel-cron-jobs` describing how to monitor Next.js cron jobs on Vercel with check-ins and error tracking, including serverless-safe patterns (`withCheckIn`, `flush()` in `finally`), grace period guidance for Hobby vs Pro, the status-blind trap, and timeout detection with max runtime; added to the sitemap and `llms.txt`, with links from `/monitoring/nextjs` and `/docs/checkins` ([#869](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/869))

---

## [1.22.14] - 2026-10-25

### Added

- **Next.js monitoring page** — new marketing page at `/monitoring/nextjs` covering errors, Web Vitals, releases, alerts, and self-hosting for Next.js apps; added to the sitemap, `llms.txt`, and linked from `/error-tracking/nextjs` and `/docs/nextjs` ([#765](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/765), [#867](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/867))

---

## [1.22.13] - 2026-10-23

### Added

- **Check-in key rotation** — the API accepts an optional `CHECKIN_ENCRYPTION_KEY_PREVIOUS` (decrypt only), so `CHECKIN_ENCRYPTION_KEY` can be rotated without losing stored check-in tokens. A new `run-checkin-reencrypt` job re-encrypts tokens with the current key (dry run by default, `--apply` to write, counts only in output). Runbook in `docs/CHECK-INS.md` ([#863](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/863))

### Changed

- **Docs** — Node SDK docs align the ingest URL, add ESM-only guidance and an Express error handler example ([#862](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/862)); leftover `tacko.io` sender references replaced ([#861](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/861))

---

## [1.22.12] - 2026-10-20

### Fixed

- **Node SDK: events lost in short-lived processes** — `@telemetry-tracker/node` 1.4.2 (with `@telemetry-tracker/core` 1.5.2) exports `async flush()` and flushes queued events on `beforeExit`; it warns on exit if events are still queued (e.g. after `process.exit()`). Long-running processes keep batching. `/docs/node` and the heartbeat example in `/docs/alerts` now `await flush()` at the end of a job (requires Node SDK 1.4.2 or later) ([#843](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/843))

---

## [1.22.11] - 2026-10-20

### Added

- **Missing-event alerts page** — new marketing page at `/features/missing-event-alerts` describing business heartbeat rules (one named event per condition, 1–24 hour window, checks about every 5 minutes, no recovery notification yet), linking to `/docs/alerts` and `/docs/checkins`; added to the sitemap and `llms.txt` ([#842](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/842))
- **README** — XERJ Corpus Hub contributor badge in the README and its German, Spanish and French versions ([#840](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/840))

### Changed

- **Heartbeat rule editor** — a "No events" condition now asks explicitly whether to watch all events in the project or a specific event; "A specific event" requires a name. Existing rules without an event name open as "All events" and behave as before. No API change ([#844](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/844))
- **Docs** — example sender in the email setup docs is now `Telemetry Tracker <info@telemetry-tracker.com>` instead of `noreply@tacko.io` ([#845](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/845))

---

## [1.22.10] - 2026-10-20

### Added

- **Business heartbeats** — `NO_EVENTS` alert conditions take an optional `eventName`, so a rule can alert when an expected custom event (for example `trackEvent("signup_verified")`) has not arrived for up to 24 hours. The alert names the event and links to the Events page filtered to it. The dashboard rule editor can now create and edit these conditions ("No events (heartbeat)": event name, window in hours, environment), defaulting to a 6-hour window with a cooldown equal to the window. Rules without `eventName` behave as before. Recipe in [docs/ALERT-RULES.md](docs/ALERT-RULES.md#business-heartbeats) and `/docs/alerts`. No recovery notification and no database migration.

---

## [1.22.9] - 2026-10-19

### Changed

- **Official contact address** — public contact links, the contact form inbox default, README and TRADEMARK now use `info@telemetry-tracker.com`. Hosted-cloud emails set Reply-To to `info@telemetry-tracker.com` (override with `TELEMETRY_EMAIL_REPLY_TO`; self-hosted instances get no default). The sending address is unchanged.

---

## [1.22.8] - 2026-10-19

### Added

- **Self-hosting** — `selfhost/` provides a one-command Docker Compose stack (Postgres + API + dashboard). The API applies migrations on start. Services start in order through healthchecks, and the API and dashboard run as a non-root user. Postgres is not published, the API and dashboard listen on 127.0.0.1, and no default secrets ship with the stack. Measured on a test box: about 4 min from clone to a healthy stack on a cold build, 12 s with built images, and about 261 MiB of container memory when idle ([#827](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/827)).

### Fixed

- **Docs** — DEPLOYMENT.md and /docs/self-hosting no longer claim the API has no Dockerfile (`apps/api/Dockerfile` has built the production API since v1.18.5) ([#831](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/831)).

## [1.22.7] - 2026-10-19

### Changed

- **Self-hosting docs** — measured setup time and idle/workload RAM and CPU for v1.22.6, a note that the API does not load `.env` itself (migrate-before-listen needs `NODE_ENV=production` in the process environment), and how to skip the resident `pnpm` wrapper processes. The local `docker-compose.yml` now binds Postgres to `127.0.0.1` and drops the obsolete `version` key ([#828](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/828)).
- **Self-hosting** — the dashboard Docker image drops the build-time `.next/cache` and `.dockerignore` skips local `.next` output: on a v1.22.6 test build the image went from 2.35 GB to 1.06 GB ([#826](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/826)).

## [1.22.6] - 2026-10-19

### Added

- **Docs** — Expo EAS Update source-map guide covering Hermes maps, per-update releases, Android device bundle names, and CI uploads; updated React Native references and handler documentation ([#820](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/820)).
- **Docs** — SDK data inventory for App Store privacy labels and Google Play Data safety ([#816](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/816), [#822](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/822)); same-origin ingest proxy guide for ad blockers ([#819](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/819)).

### Changed

- **Docs** — faster time-to-first-error in the Next.js guide ([#818](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/818)); the Server Components render error guide targets "Minified React error #441" and adds FAQ structured data ([#823](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/823)).

## [1.22.5] - 2026-10-16

### Fixed

- **SDK release process** — committed `@telemetry-tracker/node` and React Native build output now matches source (includes the [#724](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/724) crash fix), CI checks all SDK build output, and the generated API version no longer embeds the local checkout path; the release guide documents the per-package `sdk-*` tag step ([#813](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/813)).

### Changed

- **Docs** — Next.js provider config includes `release`; the source-map Action example is pinned to v1.22.4 with `project_id` optional ([#812](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/812)).

## [1.22.4] - 2026-10-16

### Fixed

- **Team members** — organization owners can remove members and see and revoke pending invites (a revoked invite link stops working); the last owner cannot be removed. Both actions are recorded in the audit log ([#714](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/714)).
- **Source maps for Next.js** — docs now cover `productionBrowserSourceMaps`, upload only browser maps from `.next/static`, and list per-plan artifact quotas; `X-Project-Id` is optional for API-key uploads (the key identifies its project); Settings → Source maps shows a copyable Project ID and links to the docs ([#704](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/704)).
- **Accessibility** — every settings switch has an accessible name, the account menu trigger is labelled, and the API keys actions column has a header name ([#627](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/627), [#628](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/628), [#629](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/629)); creating the first API key shows errors as a toast ([#626](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/626)).

### Changed

- **Docs and self-hosting** — npm READMEs for all SDK packages, Vite plugin guide links, `piiScrub`/`shutdown` in the core guide, corrected React Native `platform` guidance, and a persistent volume plus healthcheck for local Postgres ([#621](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/621)–[#624](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/624), [#630](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/630), [#631](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/631)).
- **SDK (unpublished)** — `@telemetry-tracker/node` 1.4.1 prepared: the crash handler always sends an event, even for hostile thrown values ([#724](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/724)). Not yet on npm.

## [1.22.3] - 2026-10-16

### Added

- **Private signup analytics** — Dedicated bearer-token authenticated, rate-limited read-only endpoint with UTC daily/ISO weekly counts, approved first-touch acquisition labels and affiliate signup counts. Disabled unless `SIGNUP_STATS_TOKEN` is set. Unreliable conversion metrics explicitly return null. See `docs/SIGNUP-STATS.md` ([#778](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/778)).

### Fixed

- **Recurring resolved errors reopen** — a new occurrence of a resolved issue clears its resolved state, so it returns to Unresolved and notifications ([#713](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/713)).
- **Settings redirect** — `/dashboard/settings` redirects server-side to the Profile tab without the brief "Application error" flash ([#712](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/712)).
- **Cookie notice** — after rejecting optional cookies, the notice no longer blocks clicks on the sidebar user menu and can be dismissed ([#715](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/715)).

---

## [1.22.2] - 2026-10-12

### Fixed

- **Product update emails** — tagging a new minor line (`vX.Y.0`) now automatically sends the release email for the previous line, so subscribers are no longer missed when no milestone is closed; closing a historical milestone never emails stale releases, and the workflow gains a `test_to` input for one controlled test email ([#801](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/801)).

### Changed

- **Release automation** — GitHub Releases are created automatically for production tags ([#800](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/800)).

---

## [1.22.1] - 2026-10-12

### Fixed

- **Check-in management** — Rotate URL, Pause, Resume, and Delete no longer send a JSON content-type header with an empty body, avoiding API rejection ([#797](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/797)).

---

## [1.22.0] - 2026-10-12

### Added

- **Cron and background-job check-ins** — monitors with interval or cron schedules (timezone, grace period, optional max runtime), ping URLs for success/start/fail with run IDs and exit codes, history, missed/timeout/fail alerts to existing destinations with recovery notices, rotate/pause/delete, a Node helper, and dashboard + docs at /docs/checkins. Per-project monitor caps: Free 5, Pro 50, Business 500. Requires `CHECKIN_ENCRYPTION_KEY` on the API; missed-run detection runs in the alert-rules evaluator cron ([#783](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/783)).

### Fixed

- **Cron check-ins** — support secret headers to avoid token exposure in proxy/CDN URLs, use header authentication by default in the Node helper, scrub authentication headers, and rate-limit pings by trusted client IP.

---

## [1.21.0] - 2026-10-12

### Added

- **Privacy-conscious signup funnel measurement** — consent-gated first-touch attribution now also records a coarse acquisition channel (`signup_channel`) and a sanitized first landing path (pathname plus only `utm_source`/`utm_medium`/`utm_campaign`); registrations without forwarded attribution record a `no_consent` marker only. Projects store a set-once `first_event_at` server receipt timestamp on first accepted telemetry, which raw retention never clears. Successful registrations emit a GA4 `sign_up` event only under accepted cookie consent. No IP, user agent, full referrer or fingerprint is stored. Privacy and cookie pages updated ([#791](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/791)).

### Migrations

- `20261012120000_signup_funnel` — additive nullable `User.signup_channel`, `User.first_landing_path` and `Project.first_event_at`; backfills `first_event_at` from the earliest surviving telemetry (API key `last_used_at` as approximate fallback); grants `analytics_ro` column-level SELECT on the new columns when that role exists.

---

## [1.20.2] - 2026-10-12

### Fixed

- **API rate limits** — resolve visitor IPs through the trusted Railway and Cloudflare chain instead of rotating internal proxy addresses, reject spoofed forwarding headers, isolate ingest API keys behind shared networks, and authenticate dashboard visitor forwarding so server-side auth and API requests have per-visitor buckets ([#788](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/788)).

---

## [1.20.1] - 2026-10-12

### Fixed

- **Affiliate application rate limits** — forwarded visitor IPs now require the shared server-side `AFFILIATE_CLIENT_IP_FORWARD_SECRET`, preventing direct callers from spoofing per-IP rate-limit keys ([#781](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/781)).

---

## [1.20.0] - 2026-10-12

### Added

- **Read-only MCP agent access** — opt-in `/mcp` endpoint with five privacy-minimized tools, scoped expiring read tokens, settings management, agent setup documentation and a Copy for agent issue action. Off by default; operators enable it with `TELEMETRY_MCP_ENABLED=true` ([#779](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/779)).

### Fixed

- **MCP pre-auth rate limit** — unauthenticated `/mcp` requests are rate-limited before token lookup (`RATE_LIMIT_MAX_MCP`, default 300/min); per-token and per-org limits are unchanged ([#782](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/782)).

---

## [1.19.1] - 2026-10-11

### Fixed

- **Affiliate terms** — `/affiliates/terms` now matches the approved program rules: 30 days' email notice for material changes with already-earned commission unaffected, commission disclosure required, and payout details requested by email when the balance first reaches the €50 minimum.

---

## [1.19.0] - 2026-10-11

### Added

- **Public affiliate program page** — `/affiliates` ("Earn 30% recurring commission with Telemetry Tracker") with audiences, earning examples computed from the pricing source of truth (Pro €15/mo, Business €99/mo), how it works, rules, FAQ and an application form; `/affiliates/terms` with every number rendered from the program constants. Indexable (canonical, Open Graph, sitemap). Footer link "Affiliate Program — Earn 30%" plus one mention on pricing and docs. All of it follows `NEXT_PUBLIC_AFFILIATES_ENABLED`; off = 404 and no links.
- **Affiliate applications** — No-account application form stored in Postgres (pending / approved / rejected) with validation, length limits, honeypot, per-IP rate limit, a global hourly cap and dedupe of pending applications by normalized email. Applicants are never emailed; optional founder notification via `AFFILIATE_APPLICATION_NOTIFY_EMAILS`.
- **Founder affiliate admin** — Settings → Founder → Affiliates (only for `AFFILIATE_ADMIN_EMAILS`, server-side gate): review / approve (editable suggested code) / reject applications, copy referral URL and deep links, create an affiliate directly, disable / re-enable, reporting (referred orgs, paying orgs, pending, payable, paid), record payouts and resolve needs-attention holds.
- **Privacy policy** — Short "Affiliate program applications" paragraph (shown when the program is enabled).
- **Launch flags (default off)** — The public program, application form and founder admin additionally require `NEXT_PUBLIC_AFFILIATE_PROGRAM_PUBLIC=true` (dashboard, build-time, new Dockerfile `ARG`) and `AFFILIATE_APPLICATIONS_ENABLED=true` (API), so existing `?ref=` capture can stay on while the program stays dark.
- **Signup acquisition attribution:** consent-gated first-touch UTM tags and external referrer hostname are preserved at email/password and invite registration. Existing accounts retain null attribution; affiliate referral behavior is unchanged.

### Fixed

- **Referral links through legacy auth URLs** — `/?signUp=1&ref=CODE` and `?signIn=1` redirects dropped the whole query string, losing `?ref=` / `?via=`; they now keep the referral parameters.

### Changed

- **Docs: French README** (`README.fr.md`, community contribution, #642).

### Database

- Additive migration `20261006120000_add_affiliate_applications` (new `AffiliateApplication` table; no existing tables changed). New optional API env: `AFFILIATE_APPLICATIONS_ENABLED`, `RATE_LIMIT_AFFILIATE_APPLICATION_MAX`, `AFFILIATE_APPLICATIONS_MAX_PER_HOUR`, `AFFILIATE_APPLICATION_NOTIFY_EMAILS`.

### SDK

- **`@telemetry-tracker/react-native` 1.3.1** — Hermes frame symbolication and preserved fatal handlers from #756 (npm publish follows the SDK release process).

### Security

- **Dependency patches (lockfile overrides, no major upgrades):** shell-quote 1.11.0, tinypool 2.1.2 (test runner), brace-expansion 1.1.21 / 2.1.7 / 5.0.12, browserslist 4.28.7, js-yaml 3.15.2 / 4.3.2, nanoid 3.3.18, source-map-js 1.2.2, postcss 8.5.23, postcss-selector-parser 6.1.3, baseline-browser-mapping 2.11.0, @humanfs/node 0.16.8. No migrations. No env var changes.

---

## [1.18.7] - 2026-10-11

### Fixed

- **API: Hermes symbolication.** React Native/Hermes stacks (including composed Hermes + packager source maps) now resolve to original source lines (#756).
- **Monitoring: Sentry privacy guard.** Our own operator Sentry setup (API and dashboard) pins privacy-preserving data collection so a future Sentry SDK v11 default change cannot broaden what is sent (#752).
- **Docs: Railway self-hosters upgrading to v1.18.5+.** `apps/api/Dockerfile` is auto-detected when a service's Root Directory is `apps/api`, which makes builds fail. Switch API/cron/worker services to Root Directory empty + Dockerfile `apps/api/Dockerfile` ([docs/RAILWAY.md](docs/RAILWAY.md#api--cron--worker-build-fails-with-appsapi-not-found-upgrading-to-v1185)).

### Changed

- **Docs: Expo/EAS source maps guide** for Hermes builds, and React Native SDK docs updates (#756).
- **Docs and site: Web Vitals.** LCP/INP/CLS/TTFB capture, `webVitals: false`, p75 and slow pages are now documented across SDK, Next.js and error-tracking pages (#757).
- **Site: privacy copy.** Privacy-by-default section on the Sentry alternative and migration pages (#753); privacy page lists the verified hosting region and processors (#755).
- No migrations. No env var changes.

---

## [1.18.6] - 2026-10-11

### Fixed

- **Website: factual corrections.** Vue/Nuxt (via `@telemetry-tracker/core`) and NestJS (via `@telemetry-tracker/node`) are described as supported integrations, not dedicated SDKs; Microsoft Teams listed among alert channels; marketing footer version is read from CHANGELOG at build time instead of a hardcoded `v1.2.0`; `/llms.txt` now reflects verified capabilities and limitations; dashboard-vs-API alert rule authoring and request error-rate prerequisites clarified ([#766](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/766)).

---

## [1.18.5] - 2026-10-09

### Changed

- **API: reproducible builds from `pnpm-lock.yaml`.** New `apps/api/Dockerfile` (Node 22, pnpm 9.15.9 via corepack, `pnpm install --frozen-lockfile`, `pnpm deploy --prod`). Railway API/cron/worker services previously ran `npm install` without a lockfile. Takes effect once each Railway service is switched to the Dockerfile builder (see [docs/RAILWAY.md](docs/RAILWAY.md)) ([#759](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/759)).

### Security

- **API: fastify 5.8.5 → 5.12.5, find-my-way → 9.9.0, fast-uri → 3.1.8 / 4.2.1, Prisma → 6.19.3** in the lockfile, so self-hosters and the locked build are at least as patched as the hosted API ([#759](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/759)).
- No migrations. No env var changes.

---

## [1.18.4] - 2026-10-09

### Security

- **Dashboard: Next.js 15.5.18 → 15.5.27, sharp 0.34.5 → 0.35.5** — fixes the App Router Server Actions denial of service ([GHSA-m99w-x7hq-7vfj](https://github.com/advisories/GHSA-m99w-x7hq-7vfj)), Image Optimization AVIF RCE ([GHSA-2xp9-vwfh-vxw4](https://github.com/advisories/GHSA-2xp9-vwfh-vxw4)), SSRF, cache-confusion and image DoS advisories, and sharp libvips/libheif advisories ([#754](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/754)).
- **Windows self-hosters must upgrade** — Next.js < 15.5.24 allows unauthenticated remote code execution on Windows-hosted servers (CVE-2026-75604 / [GHSA-p293-qw3h-jr36](https://github.com/advisories/GHSA-p293-qw3h-jr36)). Linux/Docker deployments (including hosted) are not affected by this one, but should still upgrade for the other fixes.
- No migrations. No env var changes.

---

## [1.18.3] - 2026-10-06

### Added

- **Dashboard Sentry release** — Browser, server, and edge Sentry now report `release` = `telemetry-tracker-dashboard@<version>` (derived at build time from `CHANGELOG.md`, no env var needed), so errors are tagged by version and release-health sessions are sent. Unresolvable version → release stays unset as before.

---

## [1.18.2] - 2026-10-06

### Fixed

- **Billing period end (Stripe dahlia)** — `checkout.session.completed` stored a null `stripe_current_period_end` because the stripe@22 SDK default API (`2026-03-25.dahlia`) only returns the period end on subscription items. The period end now uses the top-level `current_period_end` when present (older webhook payloads) and otherwise the latest `items.data[].current_period_end`; this also covers `customer.subscription.updated` / `.deleted` payloads on basil+ endpoint versions.
- **Dashboard `NEXT_PUBLIC_*` at build** — The dashboard Docker build now declares every `NEXT_PUBLIC_*` the dashboard reads as a build `ARG`, so Railway passes them into `next build`. Browser Sentry (`NEXT_PUBLIC_SENTRY_DSN`) and dashboard product telemetry (`NEXT_PUBLIC_TELEMETRY_*`), which were configured but never reached the browser bundle, start working on the next dashboard rebuild. Unset variables behave as before.

---

## [1.18.1] - 2026-10-06

### Fixed

- **Dashboard build: affiliates flag** — The dashboard Docker build now declares `NEXT_PUBLIC_AFFILIATES_ENABLED` as a build `ARG`, so Railway passes it into `next build` and the client-side `?ref=` capture can see it. Unset keeps the flag off (unchanged). Changing the flag requires a dashboard rebuild.

---

## [1.18.0] - 2026-10-05

### Fixed

- **Affiliates ledger** — Pre-payout refunds and lost disputes now only mutate the commission row. `AffiliateAdjustment` is reserved for post-payout clawbacks so payable balance is not double-counted. Mark as paid auto-includes unsettled clawbacks, refuses `amount_mismatch` / `overpay`, and serializes concurrent submits (`already_paid`, no phantom payout). After marketing consent, a remembered sessionStorage referral is promoted into the 60-day cookie even without `?ref=` in the URL.
- **Affiliates first-invoice race** — `invoice.paid` can arrive while `org.plan_tier` is still FREE (`checkout.session.completed` has not written it yet). Commission eligibility also reads hosted Pro/Business from invoice/subscription metadata (`parent.subscription_details.metadata` / `subscription_details.metadata`). If the invoice is a paid hosted subscription but the org is still FREE and that metadata is missing or ambiguous, the webhook fails so Stripe retries instead of marking processed and skipping forever. Self-hosted, explicit FREE, and zero-eligible invoices are never commissioned.
- **Affiliates Stripe basil linking** — `invoice.paid` stores `stripe_payment_intent_id` from InvoicePayment (`invoice.payments` / `invoicePayments.list`) so refunds and disputes still match after API `2025-03-31.basil` removed `Invoice.charge` / `Charge.invoice`. If `invoicePayments.list` fails, the webhook errors for retry instead of saving a commission with no payment ids. Unmatched refunds/disputes on referred orgs set `needs_attention` instead of failing silent.
- **Affiliates post-payout clawbacks** — Claw back only what was actually paid (`remaining_cents` at payout), minus every prior clawback (settled or open). Partial pre-payout refunds are respected; a second refund after a settled clawback does not re-claw the original amount.
- **Affiliates refund vs mark-as-paid** — Refund and dispute handlers take the same affiliate `FOR UPDATE` lock as payout, re-read the commission, and apply state-aware updates (no stale `pending` overwrite, no payout of a just-reduced remaining without the clawback path).

### Changed

- **Affiliates (native)** — Telemetry Tracker now owns referral attribution and 30% recurring commissions. Rewardful is fully removed (no account, JS, API, webhooks, or secrets). Visitor links use `?ref=<code>` with last-touch, a 60-day window, signup lock, and first-party sessionStorage plus an optional consent cookie. Stripe `invoice.paid` writes an idempotent commission; refunds/disputes adjust the ledger; founder admin marks payouts paid at ≥ €50 after a 30-day hold. Feature flags stay **OFF** by default. Historical Rewardful notes in 1.17.26 described the previous integration that this replaces.

### Database

- `20261004180000_add_affiliate_tables` — restored to the **Rewardful-shaped** SQL already applied in production on **1.17.27** (`migrateDeployBeforeListen`). Do not edit this file in place.
- `20261005180000_affiliate_rewardful_to_native` — forward migration from those Rewardful-shaped tables to native `Affiliate.code`, `AffiliatePayout`, `AffiliateAdjustment`, `stripe_payment_intent_id`, and related constraints. Production tables are expected empty (flags never enabled). Local/CI databases that already applied an earlier *edited* checksum of `20261004180000` need `prisma migrate reset` (or `prisma migrate resolve`); fresh databases apply the original then this forward migration.

---

## [1.17.27] - 2026-10-05

### Added

- **Affiliates (disabled by default)** — Rewardful affiliate integration behind `AFFILIATES_ENABLED` / `NEXT_PUBLIC_AFFILIATES_ENABLED` (requires Stripe). When flags are unset, webhook routes stay unregistered, admin APIs return 404, and the dashboard does not load Rewardful ([#732](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/732)).

### Fixed

- **Sentry operational privacy** — API and dashboard `beforeSend` sanitizers strip auth/API-key/session/cookie headers, request bodies, cookies, query strings, Sentry `user`, and `tt_live_*` keys; fail-closed try/catch so pathological events cannot drop reporting. `sendDefaultPii: false`, `includeLocalVariables: false`, `tracesSampleRate: 0`, and incoming request-body buffering disabled (`maxIncomingRequestBodySize: "none"`) ([#736](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/736)).

### Changed

- **/privacy** — describes Sentry as Hosted Cloud operational monitoring with EU ingest host `ingest.de.sentry.io`, without zero-PII or full EU residency claims ([#736](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/736)).
- **Affiliates attribution** — Stripe `metadata.referral` withheld only for payout holds (`affiliate_email_unknown*`); plain UUID-only `UNRESOLVED` referrals write the Rewardful UUID; founder `resolve-needs-attention` path for `AFFILIATE_ADMIN_EMAILS` ([#732](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/732)).

### Database

- **`20261004180000_add_affiliate_tables`** — additive tables `WebhookEvent`, `UserReferral`, `Affiliate`, `OrganizationReferral`, `AffiliateCommission` (applied on production API boot via `migrateDeployBeforeListen`) ([#732](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/732)).

---

## [1.17.26] - 2026-10-05

### Added

- **`@telemetry-tracker/core` 1.5.1** — sanitized browser `Script error.` handling: no fabricated SDK stacks, bounded per-window dedupe, and `context.sanitized` / `browser_error` metadata so one quirky session cannot flood App Health
- **Dashboard** — error detail distinguishes sanitized browser Script errors from normal exceptions (badge + stack panel copy)
- **Server Components digest guide** — `/error-tracking/nextjs/server-components-render-error` explains the production digest, `onRequestError`, and server stack mapping
- **Digest search** — global search and Issues search match `ErrorOccurrence.context.digest`
- **Analytics** — sanitized `app_startup` view for `analytics_ro`
- **Docs** — Sentry migration guide, and verified alert channel names

### Fixed

- **Transactional email** — brand header stays readable in Gmail dark mode. The header used a CSS gradient, which Gmail iOS does not recolor, so the light “Telemetry / Tracker” wordmark sat on a light bar. Notification and release emails now share a solid header fill with explicit text colors.
- **`@telemetry-tracker/next` 1.3.3** — `createOnRequestError` no longer keeps a Next.js digest for the life of the process. The same Error object is still reported once, and a second callback in the same turn with that digest is skipped. A later request is reported again, so occurrence counts and alert rules are not stuck at one. Cross-realm Edge errors keep `message` and `stack` when `instanceof Error` fails. Server `onRequestError` requires Next.js 15+.

### Changed


### Database

---

## [1.17.25] - 2026-09-27

### Added

- **`@telemetry-tracker/core` 1.5.0** — publish `ingestError()` so fatal Node handlers can await ingest before exit (Refs [#711](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/711); [#722](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/722))
- **`@telemetry-tracker/node` 1.4.0** — depends on core `^1.5.0`; flush-then-exit for `uncaughtException` / `unhandledRejection` (opt out of rejection exit via `exitOnUnhandledRejection: false`); middleware times response finish and calls `next()` once (Refs [#711](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/711), [#719](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/719), [#720](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/720), [#632](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/632); [#722](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/722))
- **`@telemetry-tracker/vite-plugin` 1.1.0** — publish `sourceMappingURL`-based `bundle_url` resolution (Refs [#718](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/718); [#722](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/722))

### Security

- **Post-login redirects (TT-017)** — `next` on `/login` (and legacy `signIn=1` flows) is validated against the app origin so protocol-relative, backslash, control-character, and absolute external values fall back to `/dashboard/overview`. Legitimate paths with query strings (e.g. `/dashboard/errors?range=7d`) are preserved ([#699](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/699))

### Fixed

- **Source-map GitHub Action docs (TT-021)** — `/docs/source-maps` and `docs/source-maps.md` pin `upload-source-maps` to commit `8d00f9d…` (`v1.17.24`) instead of `@main`, and warn that tags before `v1.17.18` must not be used (Refs [#721](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/721); [#723](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/723))

### Changed

- **SDK publish** — `pnpm publish:packages` requires a clean tagged `origin/main` checkout with per-package version tags pushed, stamps `gitHead`, blocks direct folder publishes / `workspace:*`, aborts if core fails before dependents, and runs publish-guard tests in CI ([#722](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/722))

---

## [1.17.24] - 2026-09-26

### Fixed

- **Next.js docs (TT-002 / TT-003)** — `/docs/nextjs` now uses the same App Router setup as `/error-tracking/nextjs` (server `layout.tsx` + client `track-page-view.tsx`), documents `apiKey` / `https://api.telemetry-tracker.com` / Settings → API keys, and no longer claims `@telemetry-tracker/next/server` is unpublished. Hosted-cloud Next.js notes aligned ([#696](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/696))

---

## [1.17.23] - 2026-09-25

### Fixed

- **Scheduled alert emails** — the alert-rules-evaluator cron needs its own `RESEND_API_KEY` and `TELEMETRY_EMAIL_FROM` (same values as the API). Missing config no longer fails silently: sweep logs include `email: "unavailable"`, and notification email failures are logged without secret values ([#693](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/693))
- **Next.js server errors** — `@telemetry-tracker/next/server` `createOnRequestError` (npm `1.3.2`) reports uncaught App Router server errors (Node and Edge). It never throws into Next.js, does not forward request headers, strips query strings from the path, and skips duplicate Error/digest reports ([#690](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/690))
- **Source map Action** — external repositories must use `Telemetry-Tracker/telemetry-tracker/.github/actions/upload-source-maps`. Docs cover Next.js webpack and Turbopack bundle URLs ([#690](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/690))
- **Docs and pricing** — `/docs/source-maps`, `/docs/self-hosting`, and `/docs/alerts`; pricing H1, ingest-unit and cap copy; sitemap `lastmod`; `/llms.txt`; metadata stays in `<head>` for crawlers. Self-hosting docs no longer imply a production Compose stack ([#690](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/690))

---

## [1.17.22] - 2026-09-25

### Fixed

- **Alert rules evaluator** — the cron waits for notification email logging to finish before disconnecting Prisma, so `notificationEmailLog.createMany` no longer hits an empty engine response. One email or rule failure is logged and does not stop the rest of the sweep ([#687](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/687))

---

## [1.17.21] - 2026-09-25

### Fixed

- **Scheduled alert rules** — `HEARTBEAT`, `NO_EVENTS`, `SESSION_DROP`, `QUOTA_PERCENT`, and scheduled `ERROR_RATE` only run from the `alert-rules-evaluator` cron. Each successful sweep records a heartbeat, and `/health` reports `alert_rules_evaluator` as `ok`, `stale`, or `never` without failing the API when the cron is missing ([#683](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/683))

### Database

- `20260925170000_scheduled_job_heartbeat` — `ScheduledJobHeartbeat`. The production API runs `prisma migrate deploy` before it listens.

---

## [1.17.20] - 2026-09-25

### Fixed

- **Dashboard root** — `/dashboard` and `/dashboard/` go to `/dashboard/overview` in middleware, including when `range` is already set, so the page-level redirect no longer flashes React #310. Overview alert links use that same URL ([#680](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/680))
- **API keys empty state** — a project with no keys no longer claims it has historical telemetry ([#680](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/680))

---

## [1.17.19] - 2026-09-25

### Fixed

- **Dashboard project context** — rejecting optional cookies no longer clears or hides the selected organization and project. Those cookies are essential; the API was falling back to another organization's default project and returning 403 ([#677](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/677))
- **Overview Web Vitals and Sessions summaries** — the dashboard telemetry proxy now forwards `performance/summary` and `sessions/summary` ([#677](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/677))
- **Dashboard URLs without `range`** — middleware adds `?range=24h` before list pages render, so the shell no longer flashes an application error (React #310) while a server `redirect()` runs ([#677](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/677))
- **Alert email for new accounts** — the master Email channel defaults to on, matching alert routing. The Alerts page warns when that channel is off so listed recipients are not skipped silently ([#677](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/677))
- **`@telemetry-tracker/next` 1.3.1** — publishes the July `useLayoutEffect` session fix. npm `1.3.0` (2026-07-02) still initializes in `useEffect`, so the first page view can miss the session ([#677](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/677))

---

## [1.17.18] - 2026-09-25

### Security

- **Source map upload keys** — `POST /api/project/source-maps` no longer accepts an ingest-only project API key. New keys are ingest-only unless source map upload is enabled. Keys that already existed keep upload access so CI does not break; rotate any key embedded in a client app ([#672](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/672))

### Fixed

- **Source map bundle URLs** — the Vite plugin and GitHub Action derive `bundle_url` from `sourceMappingURL`, so Next.js 16 Turbopack maps with a different content hash than the chunk still symbolicate ([#672](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/672))
- **Node fatal errors** — `uncaughtException` waits for the error ingest request (up to 2s) before exiting, instead of rethrowing immediately and dropping the report ([#672](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/672))

### Database

- `20260925130000_api_key_source_map_upload` — `ApiKey.source_map_upload`. The production API runs `prisma migrate deploy` before it listens.

---

## [1.17.17] - 2026-09-25

### Added

- **Pricing page** — `/pricing` shows the plan comparison instead of a 404. Nav and footer link to it ([#669](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/669))

---

## [1.17.16] - 2026-09-25

### Fixed

- **Visits page** — `/dashboard/visits` no longer crashes on load. The filters toolbar was receiving a function from the server render ([#666](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/666))

---

## [1.17.15] - 2026-09-25

### Added

- **Visits** — dashboard page for how many people visited, how long they stayed, which screens and actions they used, and country, platform, browser, and operating system breakdowns ([#663](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/663))

---

## [1.17.14] - 2026-09-24

### Fixed

- **Dashboard loading placeholders** — sidebar scope skeletons stay inside the rail (org and project) instead of spilling over the header, and page skeletons line up with the title and metric grids ([#660](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/660))
- **Stripe billing toast** — the informational “Stripe billing” popup no longer appears on every first dashboard load. Past-due, unpaid, and canceled subscriptions still show the in-page billing banner ([#660](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/660))
- **Landing page CTAs** — signed-in visitors see Open dashboard instead of Sign in and Start tracking on the nav, hero, pricing, and closing section ([#660](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/660))

---

## [1.17.13] - 2026-09-10

### Changed

- **Dashboard API query performance** — summary endpoints (`GET /api/overview`, `/api/releases/summary`, `/api/sessions/summary`, `/api/sessions`) now use window-bounded identity scans, SQL `COUNT FILTER` aggregation, page-then-enrich session lists, and skip duplicate distinct-event counts when the list window matches the metrics window. Response shapes and metric formulas are unchanged ([#657](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/657))

### Database

- **Dashboard query indexes** — composite indexes on `Event (project_id, name, created_at)`, `Event (project_id, session_id, app, created_at)`, `Event (project_id, release, created_at)`, `ErrorOccurrence (session_id)`, and `Session (project_id, user_id|anonymous_id, started_at)`, plus expression indexes on normalized `TRIM(release)` for Release Health grouping (`20260910220000_dashboard_query_perf_indexes`) ([#657](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/657))

---

## [1.17.12] - 2026-09-10

### Fixed

- **Dashboard page load** — Sessions KPI summary (`/api/sessions/summary`) no longer blocks list HTML; Overview’s performance card fetches after first paint instead of holding the document open; Releases shows a loading skeleton while the summary query runs ([#654](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/654))

---

## [1.17.11] - 2026-09-10

### Changed

- **Dashboard density** — desktop sidebar shell replaces the old horizontal dashboard tabs, with compact KPI cards, tighter overview/issues/events/performance layouts, and denser filters so the live dashboard matches the README product screenshots without changing telemetry APIs or calculations ([#650](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/650))

### Fixed

- **Notifications loader** — keep the dashboard notifications loader on the server so the new chrome shell stays a client component without pulling RSC-only code into the client bundle ([#650](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/650))

---

## [1.17.10] - 2026-09-10

### Added

- **Acquisition guides** — public landing pages for Sentry alternative, self-hosted error tracking, and Next.js / React / Node.js / React Native setup, using the same SDK snippets as the docs ([#648](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/648))

### Changed

- **Homepage positioning** — H1 and metadata now lead with free error tracking for side projects (no credit card, open source, self-hostable) ([#648](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/648))
- **SoftwareApplication JSON-LD** — offer currency is EUR to match hosted pricing ([#648](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/648))

### Fixed

- **Open Graph titles** — docs and other public pages inherit their document title instead of the homepage slogan ([#648](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/648))

---

## [1.17.9] - 2026-09-09

### Added

- **Marketing structured data** — Organization, SoftwareApplication, and WebSite JSON-LD on every public page ([#645](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/645))
- **Search Console** — optional `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` for Google site verification ([#645](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/645))

### Fixed

- **Crawler HTML** — marketing pages are static and the root layout no longer reads cookies, so `<title>`, description, Open Graph, and canonical tags flush in the initial `<head>` instead of after SDK SVG `<title>React</title>` (search engines were effectively seeing an untitled homepage) ([#645](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/645))
- **Indexability** — dashboard routes send `noindex`; robots.txt also disallows auth, design-system, `/api/`, and `/avatar/`; public docs/legal pages emit per-URL canonicals; `www.telemetry-tracker.com` 301s to the apex when that host reaches the app ([#645](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/645))

---

## [1.17.8] - 2026-09-09

### Fixed

- **Dashboard production deploy** — runtime image copies the build workspace instead of a second production-only `pnpm install` (that reinstall first ran on Railway in v1.17.7 after v1.17.6 skipped dashboard watch paths, and the failed deploy left the hosted dashboard on 502)
- **Dashboard navigation** — changing sections no longer paints a full-screen black overlay (looked like a full page reload); a thin top progress bar stays instead ([#641](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/641))
- **Dark theme contrast** — dark palette uses charcoal surfaces and stronger borders so panels, tables, and muted text stay readable ([#641](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/641))

---

## [1.17.7] - 2026-09-09

### Changed

- **Newest-first lists** — sessions default to start time (newest first); team members, custom alert rules, and webhook destinations list newest-created first; notification bell and center keep newest items first even when sources arrive unsorted ([#638](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/638))

---

## [1.17.6] - 2026-08-29

### Fixed

- **Retention job** — process projects in keyset batches and continue after a per-project failure; the cron still exits non-zero if any project failed ([#635](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/635))

### Changed

- **Dashboard Docker image** — runtime `pnpm install` no longer forces devDependencies (`--prod=false`); `NODE_ENV=production` installs production deps only ([#635](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/635))

---

## [1.17.5] - 2026-08-28

### Changed

- **Dashboard a11y** — theme picker uses `radiogroup` / `radio` ARIA semantics so screen readers announce the active theme ([#372](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/372), [#612](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/612))

---

## [1.17.4] - 2026-08-28

### Changed

- **Hosted Pro pricing** — list price €15/month (was €29); new checkouts use the Price id in `STRIPE_PRICE_PRO`. Existing Pro subscriptions keep their prior Stripe Price and stay PRO via `plan_tier` metadata ([#613](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/613))
- **Dashboard a11y** — `aria-label` on settings sidebar navigation ([#610](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/610))

---

## [1.17.3] - 2026-07-19

### Changed

- **Docs** — mark Performance / Web Vitals, Releases, and Global search as shipped in README (EN/DE/ES) and site `/docs/dashboard`; mark roadmap milestones v1.16.x and v1.17.x as shipped

---

## [1.17.2] - 2026-07-19

### Added

- **Performance Overview card** — Overview Web Vitals snapshot (LCP, INP/FID, CLS, TTFB) with Good / Needs improvement / Poor classification, rating distribution bars, scoped `View report →` to Performance, and empty-state handling when no vitals exist ([#197](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/197); milestone v1.17.x — Performance Intelligence)

---

## [1.17.1] - 2026-07-19

### Fixed

- **Concurrent error-group create race** — `findOrCreateErrorGroup` now handles Prisma P2002 on unique `(project_id, fingerprint)` by re-fetching the existing group and incrementing occurrences (`isNew: false`), so concurrent `POST /ingest/error` no longer 500s ([#599](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/599))

---

## [1.17.0] - 2026-07-19

### Added

- **Slow routes & slow pages** — Performance page tables for slowest `$request` routes (method, path, count, p50/p95, error rate) and `$web_vital` pages (path, LCP p75, CLS, samples), with pagination, small-sample callouts, and scope-preserving deep links to Events ([#196](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/196); milestone v1.17.x — Performance Intelligence)
- **Compare periods** — explicit period-comparison mode across Overview, Errors, Events, and Sessions with calendar presets (Today vs Yesterday, week, month; UTC), equal-duration custom ranges (`compare` / `compareFrom` / `compareTo`), unified New/— delta formatting, and release-vs-previous “New” handling on Releases ([#495](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/495); milestone v1.17.x — Performance Intelligence)
- **Product update email on milestone close** — closing a `vX.Y.x — …` GitHub milestone auto-sends the line-close product email (latest tag on that minor + previous minor final); tag pushes still skip; workflow `dry_run` input for previews ([docs/MARKETING-EMAIL.md](docs/MARKETING-EMAIL.md))

### Changed

- **Bugbot gate paused** — `bugbot-review` required check is a reversible no-op (`BUGBOT_REVIEW_ENABLED=false` in [`.github/workflows/bugbot-review.yml`](.github/workflows/bugbot-review.yml)); flip to `true` to restore the Cursor Bugbot wait for maintainer PRs ([CONTRIBUTING.md](CONTRIBUTING.md#ai-code-review-bugbot))

---

## [1.16.7] - 2026-07-19

### Fixed

- **Dependabot #45 / Sentry 10** — upgrade `@sentry/node` and `@sentry/nextjs` to v10 so transitive `@opentelemetry/core` lands on ≥2.8.0 (unbounded W3C baggage parse); move dashboard client init to `instrumentation-client.ts` and update `withSentryConfig` for Sentry 10 ([#590](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/590))
- **GitHub Code Quality findings** — clear open dashboard quality alerts (dead null checks, trivial conditionals, unused locals) ([#591](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/591))

---

## [1.16.6] - 2026-07-19

### Fixed

- **CodeQL medium / Actions hygiene** — harden GitHub Actions (`permissions`, pin `pnpm/action-setup`, env-based composite inputs), sanitize CR/LF in email/dashboard debug logs, and harden publish CLI (`execFile` + validated OTP args) ([#586](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/586))
- **Dependabot moderate/low alerts** — resolve transitive advisories via pnpm overrides for `js-yaml`, `yaml`, `postcss`, `uuid`, `brace-expansion`, `@babel/core`, `esbuild`, and `diff` ([#587](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/587)). **Still open:** Dependabot [#45](https://github.com/Telemetry-Tracker/telemetry-tracker/security/dependabot/45) (`@opentelemetry/core`) blocked on Sentry 9→10 (OTel 2.x)

---

## [1.16.5] - 2026-07-19

### Fixed

- **Quota alert plan context** — avoid Prisma required-relation null errors in `loadPlanContextForProject` when ingest fire-and-forget quota hooks race org cascade deletes (integration teardown), and swallow alert load failures so they cannot fail the request ([#583](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/583))

---

## [1.16.4] - 2026-07-19

### Fixed

- **Dependabot high alerts** — resolve high-severity transitive dependency alerts via lockfile upgrades and pnpm overrides: `next` (≥15.5.18), `ws` (7.5.11 / 8.21.1), `defu` (≥6.1.5), `lodash` (4.18.1), and `effect` (≥3.20.0) ([#581](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/581))

---

## [1.16.3] - 2026-07-19

### Fixed

- **CodeQL high alerts** — prefer Web Crypto for client UUID generation (non-`Math.random` fallback), replace polynomial email/slug regexes with linear checks, and correct smoke-test email assertion anchors ([#578](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/578))
- **Project slug trim order** — trim leading/trailing separators before the length clamp so a leading dash does not steal a character from the 64-char budget ([#578](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/578))

---

## [1.16.2] - 2026-07-19

### Fixed

- **Dashboard API SSRF hardening** — restrict `dashboardApiFetch` to relative `/api` paths on `API_BASE_URL` and validate error group ids before path interpolation ([#574](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/574); CodeQL #12)
- **Dashboard API URL join** — preserve an `API_URL` path prefix when resolving `/api/...` paths, and treat non-UUID error/event/session route ids as not-found instead of throwing in the URL resolver ([#576](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/576))
- **shell-quote CVE-2026-9277** — pin transitive `shell-quote` to `>=1.8.4` via pnpm override for Dependabot alert #38 ([#575](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/575))

---

## [1.16.1] - 2026-07-19

### Added

- **Global Search** — project-scoped search across issues, events, sessions, releases, and users (`/dashboard/search`, `GET /api/search`) with free text and `key:value` filters; grouped results (8 per group), keyboard navigation, ignored-key feedback, and View all deep links ([#494](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/494); [#571](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/571); milestone v1.16.x — Release Intelligence)

### Fixed

- **Global Search list parity** — align hits and View all with Issues/Events/Sessions filters: effective-release + NULL-env fallback, `metricsUntil` / nav time windows, release activity window, recent-user ranking, URL tokens as free text, AND multi-word `q`, and pending-nav submit guard ([#494](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/494))
- **Dashboard Sentry client capture** — re-check `window` inside async product-telemetry callbacks so Vitest teardown cannot throw `window is not defined` after `captureClientException`

---

## [1.16.0] - 2026-07-18

### Added

- **Releases Health** — enable `/dashboard/releases` (nav + Quick Action) with per-release sessions, active users, events, errors, adoption share, and error rate; environment/platform/date-range filters; sort by recency/adoption/errors/error rate; vs-previous-release deltas (Unknown excluded from the comparison chain); deep links to Issues/Events/Sessions ([#453](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/453); [#568](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/568); milestone v1.16.x — Release Intelligence)
- **`GET /api/releases/summary`** — aggregates release health KPIs including an explicit **Unknown** bucket in the adoption denominator
- **`release=__unknown__` filter** — URL allow-list, list/overview filters with TRIM matching, and Unknown option in release pickers so deep links never rely on an empty `release=` param

### Fixed

- **Release filter attribution** — align Unknown and known-release filters across Prisma/SQL lists, Overview KPIs/active users, issue-detail occurrences, and event-release fallback (platform-scoped; all-time for known releases; exclude event-fallback sessions from Unknown)
- **metricsUntil deep links** — honor and preserve `metricsUntil` across Overview, Release Health links, list toolbars, and nav tab switches so open-ended KPI windows stay consistent

---

## [1.15.9] - 2026-07-18

### Fixed

- **Email brand logo in Gmail** — embed the mark as a CID inline attachment instead of a hotlinked URL so Gmail Image Proxy / Cloudflare no longer shows a broken placeholder ([#559](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/559))

---

## [1.15.8] - 2026-07-18

### Added

- **GitHub CodeQL Advanced** — CI workflow scans `actions` and `javascript-typescript` on pushes/PRs to `develop`/`main`, plus a weekly schedule ([#561](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/561))

---

## [1.15.7] - 2026-07-18

### Changed

- **Docs staleness pass** — align RELEASE / PRODUCTION-READINESS / ROADMAP / MONITORING with shipped Notifications + Alert Rules, Railway `alert-rules-evaluator` cron (leave `brief-worker` alone), and corrected ops notes (CI does not migrate production; Slack/Discord Delivery shipped) ([#556](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/556))

---

## [1.15.6] - 2026-07-18

### Fixed

- **Settings Field label association** — `Field` and `SettingsToggle` wire `htmlFor` / `id` so settings labels activate their controls (alerts, notifications, preferences, labs) ([#460](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/460))

### Changed

- **Product update email on line close** — send when finishing the last intended release of a minor (`vX.Y.*`), summarizing the whole line since the previous product email; do not auto-send on the first `.0` of the next milestone. Workflow `line_close` + `--line-close` compose full-minor CHANGELOG; mid-line patches stay skip ([#553](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/553); [docs/MARKETING-EMAIL.md](docs/MARKETING-EMAIL.md), [docs/RELEASE.md](docs/RELEASE.md))

---

## [1.15.5] - 2026-07-18

### Changed

- **Dependency security bumps** — Dependabot group update: `fastify` 5.8.5, `next` 15.5.18, `postcss` 8.5.10, `vitest` 3.2.6, plus transitive `fast-uri` / `picomatch` ([#551](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/551))

---

## [1.15.4] - 2026-07-18

### Changed

- **Vite dependency alignment** — pin `vite@7.3.5` via root `pnpm.overrides` (Dependabot bump from 7.3.2) so the monorepo resolves a single patched Vite ([#545](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/545))

---

## [1.15.3] - 2026-07-18

### Fixed

- **Production smoke billing portal probe** — `scripts/smoke-production.sh` sends `-d '{}'` with `Content-Type: application/json` on `POST …/billing/portal` so Fastify no longer rejects an empty body (Sentry `FastifyError` during v1.15.2 smoke) ([#547](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/547))

---

## [1.15.2] - 2026-07-18

### Added

- **Alert rules built-in integration** — error-spike and quota alerts are system-managed `AlertRule` rows (`source=SYSTEM`, stable `migration_key`); idempotent ensure/backfill from `alert_settings`; dual-write via alert-settings API; custom CRUD/evaluators skip SYSTEM so delivery stays on `fireProjectAlert` with legacy dedupe keys ([#535](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/535); parent [#493](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/493))
- **Alert rules dashboard UX** — edit existing rules, multi-condition (AND) authoring matching the API, clearer opaque destination picker, and validation/empty-state polish on Alerts → Custom rules ([#533](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/533); parent [#493](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/493))
- **Alert rules conditions + scheduled evaluator** — API support for `ERROR_RATE`, `SESSION_DROP`, `NEW_ERROR_GROUP`, `AFFECTED_USERS`, `QUOTA_PERCENT`, `NO_EVENTS`, and `HEARTBEAT`; skip-safe unknown condition types; ingest + scheduled evaluation paths with shared `last_fired_at` cooldown into `fireProjectAlert`; cron entrypoint `alert-rules-evaluator` ([#534](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/534); parent [#493](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/493))

### Fixed

- **Event ingest environment normalization** — `/event` and `/batch` now trim/cap `environment` like sessions and errors so AlertRule `NO_EVENTS` / `HEARTBEAT` environment filters match stored rows ([#534](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/534))
- **Alert rule cooldown** — fires are gated by elapsed time since `last_fired_at` (atomic claim), not wall-clock dedupe buckets, so scheduled conditions cannot re-fire when a cooldown bucket rolls ([#534](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/534))
- **Scheduled alert-rules org gate** — evaluator skips soft-deleted projects and soft-deleted organizations, matching ingest API-key auth ([#534](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/534))

### Changed

- **Alert rules docs / ops** — [docs/ALERT-RULES.md](docs/ALERT-RULES.md) and [docs/RAILWAY.md](docs/RAILWAY.md) document scheduled evaluation cadence (`ALERT_RULES_SCHEDULE_INTERVAL_MINUTES`, default 5); built-in spike/quota migration and dual-write noted in ALERT-RULES

### Database

- `AlertRule.source` / `system_kind` / `migration_key` for system-managed built-in rules (`20260718140000_alert_rule_system_builtin`)
- `AlertRule.last_fired_at` for concurrency-safe cooldown claims (`20260718120000_alert_rule_last_fired_at`)

## [1.15.1] - 2026-07-17

### Fixed

- **Marketing reserved email domains** — reject RFC/example reserved domains (e.g. `example.com`, `*.test`) on marketing subscribe, and skip those addresses when sending product update emails so Resend 422s no longer abort release broadcasts ([#539](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/539))

---

## [1.15.0] - 2026-07-17

### Added

- **Alert rules (foundation)** — configurable per-project rules with `Condition[]` (AND), opaque `destinationIds` resolved by Notifications (`project-email` + `ProjectWebhook` ids), Alerts → Custom rules CRUD, and ingest-time evaluation for `ERROR_COUNT` with cooldown dedupe into existing `fireProjectAlert` fan-out ([#532](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/532); parent vision [#493](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/493); milestone v1.15.x). Rules decide conditions → trigger → bindings; Notifications owns delivery.
- **Alert Rules docs** — [docs/ALERT-RULES.md](docs/ALERT-RULES.md) separation of concerns, condition model, and destination binding notes; ALERT-WEBHOOKS cross-links updated

### Database

- `AlertRule` table (`conditions` JSON AND-array, `destination_ids` opaque refs); `AlertRuleType.ALERT_RULE` for custom-rule firings (`20260717220000_alert_rules`)
- `ErrorOccurrence.environment` for accurate alert-rule environment scope (group-level env remains a last-seen tag only) (`20260717223000_error_occurrence_environment`)

---

## [1.14.4] - 2026-07-17

### Fixed

- **Alert webhook delivery on Node 24** — pinned HTTPS `lookup` now returns an address array when Node requests `{ all: true }`, fixing `Invalid IP address: undefined` delivery failures

### Changed

- **Release process** — document merge-only-when-required-checks-are-green and milestone close-out notes ([#526](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/526))

---

## [1.14.3] - 2026-07-17

### Added

- **Slack alert notifications** — add Slack Incoming Webhook destinations on Alerts → Delivery; worker POSTs Slack Block Kit–compatible JSON (title, body, rule, dashboard link) when alerts fire; Integrations catalog marks Slack connected when an enabled Slack destination exists ([#223](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/223); parent vision [#492](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/492); builds on [#225](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/225))
- **Discord alert notifications** — add Discord webhook destinations on Alerts → Delivery; worker POSTs embed JSON (title, body, rule, dashboard link) when alerts fire; Integrations catalog marks Discord connected when an enabled Discord destination exists ([#224](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/224); parent vision [#492](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/492))
- **Telegram and Microsoft Teams alert channels** — add Teams Incoming Webhook and Telegram Bot API (`sendMessage` + chat id) destinations on Alerts → Delivery; Integrations catalog marks each connected when an enabled destination exists ([#500](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/500); parent vision [#492](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/492))

### Database

- `ProjectWebhook.provider` (`GENERIC` | `SLACK` | `DISCORD` | `MICROSOFT_TEAMS` | `TELEGRAM`) and optional `config` JSON for provider-specific non-secret settings (e.g. Telegram chat id)

---

## [1.14.2] - 2026-07-17

### Added

- **Email alert delivery** — branded templates for error spike, new error, quota near/exceeded, and generic/custom alerts; per-project email recipients (roles + additional addresses) on Alerts → Email recipients; quiet hours apply to email as well as in-app; temporary mute and digest preference hooks in Settings → Notifications ([#499](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/499); parent vision [#492](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/492))

---

## [1.14.1] - 2026-07-17

### Added

- **Notification Center** — `/dashboard/notifications` inbox with day grouping, read/unread, project and type filters, and links into the dashboard; bell feed gains a “View all” entry while remaining the compact active-project preview ([#508](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/508); parent vision [#492](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/492))

---

## [1.14.0] - 2026-07-17

### Added

- **Alert webhooks** — configure HTTPS destinations per project on Alerts → Delivery; `fireProjectAlert` enqueues durable `PENDING` deliveries (worker POSTs signed `alert.fired` JSON with DNS-pinned SSRF checks + retry); operators can browse delivery status in the same Delivery section ([#225](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/225); parent vision [#492](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/492))

### Database

- `ProjectWebhook` and `AlertWebhookDelivery` tables for outbound alert webhook destinations; delivery rows use claim/lease fields (`PENDING`/`PROCESSING`, `lease_owner`, `lease_expires_at`, `next_attempt_at`) plus attempt/dead-letter history

---

## [1.13.2] - 2026-07-17

### Fixed

- **Navigation overlay** — profile/settings links from the user menu, quick actions, and theme entry use the shared nav loader; soft navigations keep the overlay visible for a short minimum so fast settings pages still show it ([#503](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/503))

---

## [1.13.1] - 2026-07-17

### Fixed

- **Navigation overlay** — after a workspace/project switch, keep the full-screen loader until the refresh settle hold finishes (not only when the nav scope ack arrives), so list/overview RSC is less likely to flash stale data

---

## [1.13.0] - 2026-07-17

### Added

- Dashboard: full-screen loading overlay while switching app, environment, workspace, project, section tabs, settings pages, time range, and command-palette / keyboard navigation ([#484](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/484)).
- **Rename project** — owners can update project name and slug from Settings → Organization; project switcher “Rename this project” links to the edit form ([#480](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/480))
- **Rename workspace** — owners can update the organization name from Settings → Organization; org switcher “Rename your workspace” links to the edit form ([#482](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/482))

### Fixed

- **Overview session counts** — fix Postgres syntax error (42601 near `s`) on `GET /api/overview` when environment or release filters are set (missing `AND` before upper-bound `started_at` / `created_at` clauses) ([#490](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/490))

### Changed

- Dashboard: errors, events, and sessions list pages load filters, summary, and the table first; analytics panels render below the list and fetch after paint so above-the-fold content is not blocked ([#486](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/486)).

---

## [1.12.1] - 2026-07-17

### Fixed

- **Logout** — Log out no longer closes the user menu before the server action runs (which aborted logout and left the session cookie intact)

---

## [1.12.0] - 2026-07-16

### Added

- **Ingest PII scrubbing** — default server-side redaction of emails, tokens, API keys, and sensitive keys in error messages/stacks/context and event properties before persistence; disable with `TELEMETRY_INGEST_PII_SCRUB=false` ([#470](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/470))
- **PII scrubbing (Phase 2)** — optional SDK `piiScrub` in `@telemetry-tracker/core` 1.4.0; project deny-list keys (`pii_scrub_settings`) on Alerts; ingest merges deny-keys with server defaults ([#470](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/470))
- **PII scrubbing (Phase 3a)** — phone / payment-card text heuristics; opt-in `scrubSessionUserEmail`; organization audit events on PII settings changes ([#470](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/470))
- **PII scrubbing (Phase 3b)** — opt-in CLI backfill for stored events/errors/sessions (`pnpm --filter api pii-scrub-backfill`) ([#470](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/470))

### Database

- Migration `20260716200000_project_pii_scrub_settings` — `Project.pii_scrub_settings` JSON

### Fixed

- **Alerts PII settings** — failed or invalid settings responses no longer crash the page or allow saving empty deny-keys that would wipe stored project keys

---

## [1.11.3] - 2026-07-16

### Fixed

- **Errors summary** — avoid `Prisma.join([])` crash on `GET /api/errors/summary` when no release/platform filter is set ([#468](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/468))

---

## [1.11.2] - 2026-07-16

### Fixed

- **Dashboard Docker build** — commit missing `@telemetry-tracker/core` `device-context` dist artifacts; rebuild workspace packages in the Dockerfile before `next build` so Railway does not fail with `Can't resolve './device-context.js'`

---

## [1.11.1] - 2026-07-16

### Added

- **Product telemetry (dogfood)** — optional `@telemetry-tracker/next` on `/dashboard` for visits, sessions, and browser errors when `NEXT_PUBLIC_TELEMETRY_INGEST_URL` + `NEXT_PUBLIC_TELEMETRY_API_KEY` are set (marketing/docs unchanged) ([#463](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/463))
- **SDK** — `shutdown()` in `@telemetry-tracker/core` / `@telemetry-tracker/next`; `TelemetryProvider` tears down on unmount so leaving `/dashboard` stops ingest ([#463](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/463))
- **SDK** — `TelemetryProvider` inits in `useLayoutEffect` so the first `useTrackPage` screen attaches to the new session ([#464](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/464))

---

## [1.11.0] - 2026-07-16

### Added

- **Errors platform** — persist `platform` on error groups/occurrences; Platform filter on Errors; include in filter-options ([#445](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/445))
- **Session environment & release** — store on `Session` at ingest; SDK sends `release` on session payloads; filters prefer session columns with event fallback ([#446](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/446), [#447](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/447))
- **Overview scope** — Platform and Release filters on Overview ([#445](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/445), [#448](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/448))
- **List columns** — Sessions Platform; Events Release + First seen; Errors Release, Users/Sessions affected ([#449](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/449), [#450](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/450), [#451](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/451), [#456](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/456))
- **Error detail** — Sessions affected, fingerprint, trend sparkline; clickable session links ([#451](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/451), [#454](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/454))

### Changed

- **Errors first/last seen** — when filtering by release or platform, timestamps reflect matching occurrences (not only fingerprint lifetime) ([#455](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/455))
- **React Native docs** — prefer `Platform.OS` → `ios`/`android`/`web`; document `release` (app version) and `environment` ([#452](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/452), [#457](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/457))

### Database

- Migration `20260715220000_error_platform_session_env_release` — `ErrorGroup.platform`, `ErrorOccurrence.platform`, `Session.environment`, `Session.release`

---

## [1.10.0] - 2026-07-15

### Added

- **Workspace brief (API)** — Phase Async-A: Postgres-backed `BriefCompleted` and `BriefGenerationJob` storage, organization-scoped background worker, async read path (current → stale → enqueue + factual fallback), and `meta.source: "stale"` ([#440](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/440))

### Changed

- **Workspace brief (API)** — synchronous AI read path and L1 cache removed from `POST /api/meta/brief/workspace`; generation is worker-driven with immutable `requestId` per job

---

## [1.9.2] - 2026-07-15

### Added

- **Dashboard** — copy-to-clipboard button on JSON context blocks (event properties and error context) ([#232](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/232), [#439](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/439))

---

## [1.9.1] - 2026-07-14

### Changed

- **Release product email** — dashboard-aligned HTML template with branded header, version pill, and CTAs; resolves relative CHANGELOG links for email clients; blocks unsafe link schemes ([#437](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/437))

---

## [1.9.0] - 2026-07-14

### Added

- **Analytics lists** — client-side table sort and pagination for sessions, errors, and events without full page reload ([#418](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/418), [#432](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/432))
- **Pagination** — Previous and Next controls on shared list pagination ([#365](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/365), [#433](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/433))
- **Time range UX** — default **24h** on first visit; explicit **No date filter** uses `range=none` ([#420](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/420), [#427](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/427))
- **Loading feedback** — transitions and route skeletons when changing time range, filters, or app scope ([#421](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/421), [#419](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/419), [#427](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/427), [#428](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/428))
- **Overview** — all-apps banner, metric definition help, remove duplicate Ingest mix card ([#423](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/423), [#427](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/427))
- **Sessions analytics** — average session duration per user ([#424](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/424), [#429](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/429)); new vs returning user cohorts ([#425](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/425), [#431](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/431)); user first-seen on session detail ([#426](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/426), [#430](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/430))
- **Workspace brief (API)** — Phase 3C orchestration with snapshot signing, semantic cache, circuit breaker, and `POST /api/meta/brief/workspace` + ack ([#416](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/416))

### Changed

- **Time range picker** — clearer copy when the table is unfiltered but charts use a recent window ([#422](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/422), [#427](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/427))

---

## [1.8.11] - 2026-07-14

### Added

- **Team settings** — copy invite link button on Settings → Team members ([#367](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/367), [#413](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/413))

### Changed

- **Documentation** — Spanish README translation ([#214](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/214), [#412](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/412))

---

## [1.8.10] - 2026-07-13

### Added

- **Labs settings** — user-scoped `labs_preferences` with `GET`/`PATCH /api/meta/labs-preferences`; Settings → Labs toggles (including command palette ⌘K gating in top nav) persisted per user ([#360](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/360), [#409](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/409))

---

## [1.8.9] - 2026-07-13

### Added

- **Integrations hub** — `GET /meta/organizations/:orgId/integrations` with session auth and org membership checks; dashboard Settings → Integrations loads connected state from the API (GitHub, Stripe, and catalog stubs for Slack, Discord, webhooks) ([#359](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/359), [#406](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/406))

---

## [1.8.8] - 2026-07-13

### Added

- **Organization audit log** — org-scoped trail for dashboard security and profile actions (login, password change, session revoke, profile and avatar updates); `GET /meta/organizations/:orgId/audit-log` with cursor pagination; Settings → Audit log UI ([#358](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/358), [#403](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/403))

---

## [1.8.7] - 2026-07-12

### Fixed

- **Avatar access** — exclude deleted orgs from avatar access

---

## [1.8.6] - 2026-07-12

### Added

- **Profile avatars** — upload PNG/JPEG/WebP (≤512 KB) to Cloudflare R2; `avatar_key` on `User`; authenticated API and dashboard `/avatar/[userId]` proxy; profile settings, user menu, and team members ([#361](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/361), [#396](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/396))

### Fixed

- **Avatar upload** — accept standard image `Content-Type` values so browser uploads are not rejected with 415 ([#396](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/396))

---



## [1.8.5] - 2026-07-12

### Added

- **Security settings** — list and revoke dashboard sessions (device/browser hints on sign-in), change password via API; settings page loads real session data ([#357](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/357), [#390](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/390))

### Fixed

- **Issue detail tabs** — ARIA `tablist` / `tab` / `tabpanel` roles and wiring for Stack trace and Occurrences ([#379](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/379), [#393](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/393), thanks [@MFA-G](https://github.com/MFA-G))
- **Security settings** — refresh session list after password change; surface session fetch errors; correct iOS vs macOS labels in session user-agent parsing ([#390](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/390))

---

## [1.8.4] - 2026-07-12

### Changed

- **Marketing hero** — updated supporting line copy under the primary CTAs

---

## [1.8.3] - 2026-07-12

### Added

- **Dashboard Sentry** — optional `@sentry/nextjs` error monitoring (client, server, edge); gated on `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN`; `error.tsx` / `global-error.tsx` capture; docs updated ([#385](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/385), closes [#385](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/385))

---

## [1.8.2] - 2026-07-12

### Added

- **Preferences settings** — `GET`/`PATCH /api/meta/dashboard-preferences` persist dashboard defaults (time range, table density, resolved issues, usage analytics); settings page loads and saves via server action ([#356](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/356), closes [#356](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/356))

---

## [1.8.1] - 2026-07-12

### Fixed

- **Release email ops** — shared `changelog-section` resolves `CHANGELOG.md` from the script module path (not cwd), parses dated semver section headers correctly, and the release-email workflow falls back to `origin/main` when a tag is pushed before the release merge lands ([#355](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/355))

### Changed

- **Release docs** — document release-email CHANGELOG lookup and tag/merge ordering ([#355](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/355))

---

## [1.8.0] - 2026-07-12

### Added

- **Profile settings** — `PATCH /api/auth/me` updates `displayName`; dashboard profile page loads real user data and saves via server action ([#98](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/98))

### Changed

- **Settings hub** — What's new reads `CHANGELOG.md` via `loadChangelog()`; contact support links to GitHub issues and shows platform version from API `/health`; profile and changelog nav items no longer marked coming soon ([#98](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/98))

---

## [1.7.4] - 2026-07-12

### Added

- **Production monitoring** — `docs/MONITORING.md` runbook (Sentry, uptime, on-call); `scripts/check-production-uptime.sh` external probe; GitHub Actions **Production uptime** workflow every 15 minutes on `main` ([#93](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/93))

---

## [1.7.3] - 2026-07-12

### Added

- **Registration policy** — document open vs invite-only production signup (`docs/REGISTRATION-POLICY.md`); optional `EXPECT_REGISTRATION_POLICY` check in `scripts/verify-prod-config.sh` ([#344](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/344), closes [#92](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/92))

### Changed

- **Deployment docs** — link `TELEMETRY_ALLOW_REGISTRATION` to registration policy runbook ([#344](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/344))

---

## [1.7.2] - 2026-07-11

### Added

- **Contributing** — README section pointing newcomers to `good first issue` labels ([#337](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/337))

### Changed

- **German README** — translate remaining English in screenshot captions ([#339](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/339))
- **CI** — `bugbot-review` workflow: require Cursor Bugbot only on maintainer PRs; fork/external contributor PRs pass automatically ([#340](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/340))

---

## [1.7.1] - 2026-07-09

### Changed

- **Release email ops** — document that `TELEMETRY_EMAIL_FROM` must use a verified Resend domain (`noreply@tacko.io`, not `@telemetry-tracker.com`); fail fast with setup guidance on Resend domain verification errors ([#334](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/334))

---

## [1.7.0] - 2026-07-09

### Added

- **`@telemetry-tracker/vite-plugin`** — Vite/Rollup plugin uploads `.map` files after `vite build`; optional delete from public output; documented in [docs/sdk-vite.md](docs/sdk-vite.md) ([#231](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/231))

---

## [1.6.6] - 2026-07-09

### Added

- **Production config verifier** — `scripts/verify-prod-config.sh` runs external checks for the Railway deployment checklist (health, ingest/read auth, CORS, dashboard reachability); documented in [DEPLOYMENT.md](DEPLOYMENT.md) ([#325](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/325), [#85](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/85))
- **German README** — `README.de.md` with full German translation of the project README ([#246](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/246))

---

## [1.6.5] - 2026-07-09

### Added

- **Retention dry-run** — `pnpm --filter api retention -- --dry-run` counts rows that would be pruned without deleting; cron logs include `dryRun` in JSON output ([#320](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/320), [#86](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/86))

### Changed

- **Railway ops runbook** — step-by-step retention cron setup, Postgres backup/restore (PITR, snapshots, `pg_dump`), and production-readiness checklist updates ([#320](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/320), [#86](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/86))

---

## [1.6.4] - 2026-07-09

### Changed

- **API `/health` version** — build injects the latest released semver from [CHANGELOG.md](../CHANGELOG.md); `TELEMETRY_API_VERSION` is optional override only (no per-release Railway env) ([#317](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/317))

---

## [1.6.3] - 2026-07-09

### Added

- **Health endpoint metrics** — `GET /health` always includes `version` (build-time from CHANGELOG; optional `TELEMETRY_API_VERSION` override); database probe reports `database_latency_ms` when `HEALTH_CHECK_DATABASE=true`; optional `HEALTH_DETAILED=true` adds `uptime_seconds` and `node_version` for self-host monitoring ([#234](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/234))

---

## [1.6.2] - 2026-07-09

### Added

- **Self-hosted source map uploads** — GitHub Action `base_api_url` input for CI uploads against a custom API host ([#303](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/303))

---

## [1.6.1] - 2026-07-09

### Added

- **Source map upload GitHub Action** — composite action at `.github/actions/upload-source-maps` for CI uploads of `.map` files ([#253](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/253))
- **Source map CI upload auth** — `POST /api/project/source-maps` accepts project API keys (`X-API-Key` or `Authorization: Bearer`) for CI uploads; GitHub Action uses `api_key` input instead of session cookie ([#304](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/304))

---

## [1.6.0] - 2026-07-08

Continues **v1.6.0 — Launch hardening** ([#3](https://github.com/Telemetry-Tracker/telemetry-tracker/milestone/3)).

### Added

- **Automated product update email** — MINOR/MAJOR `vX.Y.Z` tag push triggers [Release product email](.github/workflows/release-email.yml); patch-only tags skipped ([#291](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/291))
- **`MarketingReleaseEmailSend`** — per-subscriber delivery ledger so workflow retries skip already-sent recipients and do not rotate unsubscribe tokens again
- **Release email scripts** — semver bump check, idempotent send with `--previous-version` / `--force` for manual override

### Changed

- **Marketing & release docs** — automation secrets, migrate-before-tag runbook order, and backfill guidance ([MARKETING-EMAIL.md](docs/MARKETING-EMAIL.md), [RELEASE.md](docs/RELEASE.md))

### Database

- Migration `20260708140000_marketing_release_email_send` — `MarketingReleaseEmailSend` table

---

## [1.5.18] - 2026-07-08

### Fixed

- **Overview Signals charts** — restore visible Y-axis labels (remove negative left margin)
- **Overview key metrics** — full-width KPI sparklines on all breakpoints
- **Dashboard top nav** — align scope picker row with page content column

---

## [1.5.17] - 2026-07-08

Continues the **v1.5.0 — Analytics dashboard** milestone ([#195](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/195)).

### Added

- **Performance dashboard page** — KPI row (LCP, INP/FID, CLS, TTFB with prior-period compare and sparklines), vitals-over-time charts with bucket control, Good/Needs improvement/Poor rating bars, env/platform/release filters, and optional avg response + Apdex when `$request` data exists ([#195](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/195))

### Fixed

- **Performance page labels** — page subtitle and rating distribution caption use the API metrics window label (e.g. “Last 7 days”) instead of “Recent data” when no time filter is selected

---

## [1.5.16] - 2026-07-08

Continues the **v1.5.0 — Analytics dashboard** milestone ([#194](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/194)).

### Added

- **`GET /api/performance/summary`** — Web Vitals aggregates (p75/p95 LCP, INP/FID, CLS, TTFB), Good/Needs improvement/Poor rating distribution, per-vital time series, and Node `$request` latency (avg, p95, Apdex) with app/env/release/platform filters ([#194](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/194))

---

## [1.5.15] - 2026-07-08

Continues the **v1.5.0 — Analytics dashboard** milestone ([#193](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/193)).

### Added

- **SDK Web Vitals ingest** — browser/Next SDK captures LCP, INP, CLS, and TTFB as `$web_vital` events ([#193](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/193))

### Fixed

- **SDK Web Vitals opt-out** — re-init with `webVitals: false` stops `$web_vital` events (including async import race)
- **SDK Web Vitals unload flush** — batched vitals flush with keepalive on page hide and tab hidden so CLS/LCP on short visits are not lost

---

## [1.5.14] - 2026-07-08

### Fixed

- **Overview key metrics sparklines** — full-width charts on mobile; keep compact width only in multi-column desktop grids

---

## [1.5.13] - 2026-07-08

### Fixed

- **Sessions KPI sparklines** — use null gaps for empty rate/duration buckets; horizontal mobile layout with fixed-width charts
- **Sessions table on mobile** — truncate user/session IDs, fix duration bar overflow, and restore horizontal scroll for clipped timestamps

---

## [1.5.12] - 2026-07-08

### Fixed

- **Overview page crash** — precompute error detail links on the server instead of passing a function into the top-errors client panel (fixes RSC boundary error on `/dashboard/overview`)

---

## [1.5.11] - 2026-07-08

Continues the **v1.5.0 — Analytics dashboard** milestone ([#183](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/183)).

### Added

- **Overview KPI row** — errors, events, and sessions cards with prior-period compare and sparklines; avg response time and Apdex when Node `$request` duration data exists ([#272](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/272), [#183](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/183))
- **`GET /api/overview`** — `kpiSparklines`, optional `requestMetrics`, `metricsTopErrorGroups`, and `recentSessions` for the overview hero layout
- **Overview layout** — polished telemetry volume chart and top-errors / recent-sessions grid

---

## [1.5.10] - 2026-07-08

Continues the **v1.5.0 — Analytics dashboard** milestone ([#192](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/192)).

### Added

- **Sessions filters and context** — search by user id/email/country/device; Environment, Release, and Country filters; country flag and browser/OS columns; optional user email from `identify()` ([#269](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/269), [#192](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/192))
- **Session ingest** — `country`, `device_browser`, `device_os`, and `user_email` on `POST /ingest/session`; SDK sends device/country context and patches identity on `identify()`
- **`GET /api/sessions`** — list/detail rows include geo/device/email context; summary and analytics honor the expanded filter set

### Database

- Migration `20260708120000_session_geo_device_email` — session geo, device, and email columns

---

## [1.5.9] - 2026-07-07

Continues the **v1.5.0 — Analytics dashboard** milestone ([#191](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/191)).

### Added

- **Sessions enriched table** — duration with relative bar, pages/events counts, crash-free status badge, default sort by duration, and matching detail fields ([#266](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/266), [#191](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/191))
- **`GET /api/sessions`** — enriched list rows with duration, event/page aggregates, and healthy/warning status aligned with sessions summary rules

---

## [1.5.8] - 2026-07-07

Continues the **v1.5.0 — Analytics dashboard** milestone ([#190](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/190)).

### Added

- **Sessions analytics panels** — sessions-over-time area chart with Hour/Day/Week bucket control and platform donut, scoped to sessions list filters ([#264](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/264), [#190](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/190))
- **`GET /api/sessions/analytics`** — filtered session volume series and platform groupBy aligned with the sessions list

---

## [1.5.7] - 2026-07-07

Continues the **v1.5.0 — Analytics dashboard** milestone ([#189](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/189)).

### Added

- **Sessions page summary KPIs** — total sessions, users, avg duration, bounce rate, and crash-free rate with prior-period compare and sparklines ([#262](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/262), [#189](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/189))
- **`GET /api/sessions/summary`** — filtered-window session KPIs aligned with the sessions list

---

## [1.5.6] - 2026-07-07

Continues the **v1.5.0 — Analytics dashboard** milestone ([#188](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/188)).

### Added

- **Events capture taxonomy** — Auto-captured vs Custom badges on grouped event names (`$`-prefixed SDK events vs custom names) ([#259](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/259), [#188](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/188))

---

## [1.5.5] - 2026-07-07

Docs-only PATCH — contributor workflow ([#256](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/256)).

### Changed

- **Contributing** — GitHub default branch is now **`develop`**; README, PR template, and release docs updated so fork PRs target integration instead of **`main`**

---

## [1.5.4] - 2026-07-07

Continues the **v1.5.0 — Analytics dashboard** milestone ([#187](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/187)).

### Added

- **Events list trend sparklines** — per-event-name occurrence mini-charts in the grouped table, scoped to the active filters and metrics window ([#252](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/252), [#187](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/187))

---

## [1.5.3] - 2026-07-07

Continues the **v1.5.0 — Analytics dashboard** milestone ([#186](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/186)).

### Added

- **Events analytics panels** — events-over-time line chart, top events with share % and horizontal bars, and platform breakdown donut scoped to Events page filters ([#249](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/249), [#186](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/186))
- **`GET /api/events/analytics`** — filtered volume series, top event names, and platform groupBy for the events list ([#249](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/249))

---

## [1.5.2] - 2026-07-07

Continues the **v1.5.0 — Analytics dashboard** milestone ([#185](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/185)).

### Added

- **Events page summary KPIs** — headline metrics row (total events, distinct users, unique event names, distinct sessions) with prior-period comparison ([#245](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/245), [#185](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/185))
- **`GET /api/events/summary`** — filtered-window KPIs for the events list ([#245](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/245))
- **Events grouped table** — paginated, sortable event-name catalog with in-range counts, user totals, and share % ([#245](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/245))

### Changed

- **Events list** — primary view groups occurrences by event name (`view=grouped` default); raw occurrence log available via `view=raw` ([#245](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/245))

---

## [1.5.1] - 2026-07-07

Continues the **v1.5.0 — Analytics dashboard** milestone ([#182](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/182), [#241](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/241)).

### Added

- **Errors analytics panels** — stacked errors-over-time by type and top error types with share % and sparklines ([#242](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/242), [#182](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/182))
- **`GET /api/errors/analytics`** — filtered stacked series and top-type rankings aligned with errors summary filters ([#242](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/242))
- **Errors list type badges and trend sparklines** — per-row error type from message prefix and occurrence trend mini-charts ([#242](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/242))

### Fixed

- **Errors summary KPIs** — scope `events_count` and error rate when status or search filters are active ([#241](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/241))
- **Errors list sort** — sort by Occurrences uses in-range counts via aggregate SQL path ([#241](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/241))
- **Errors analytics totals** — top-type counts use the full KPI window when the stacked chart is bucket-capped ([#242](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/242))

---

## [1.5.0] - 2026-07-07

First release of the **v1.5.x — Analytics dashboard** milestone ([#181](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/181)).

### Added

- **Errors page summary KPIs** — headline metrics row (total errors, affected users, error rate, unique groups, resolved groups) with prior-period comparison ([#235](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/235), [#181](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/181))
- **`GET /api/errors/summary`** — filtered-window KPIs for the errors list ([#235](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/235))

### Changed

- **Errors list Count column** — shows in-range occurrence counts instead of lifetime totals ([#235](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/235))
- **Errors list release filter** — filter by release in the toolbar; filter options union event and error-occurrence releases ([#235](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/235))

---

## [1.4.13] - 2026-07-07

### Changed

- **Marketing screenshots** — homepage hero and product errors section use theme-aware light/dark PNGs aligned to the v1.4.12 analytics UI ([#198](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/198))
- **README** — dashboard and errors screenshots use `<picture>` with `prefers-color-scheme` for GitHub rendering ([#198](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/198))

---

## [1.4.12] - 2026-07-07

### Added

- **Analytics UI design system** — shared panel components, metric rows, and list shells for consistent dark analytics chrome across overview, issues, events, sessions, and alerts ([#178](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/178))

### Changed

- **Issue detail** — Sentry-style layout with metrics row, stack trace / occurrences tabs, and sidebar tags and timeline ([#178](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/178))
- **Issues list** — dense table view (error, app, environment, status, count, last seen) instead of card list ([#178](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/178))

### Fixed

- **Issue detail tab** — reset active tab when navigating between issue URLs ([#178](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/178))
- **Issue detail KPI** — `GET /api/errors/:id` now includes `users_affected` and `sessions_affected` (same logic as the issues list) ([#178](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/178))
- **Issue detail metrics** — occurrence count labeled **Occurrences** instead of **Events** ([#178](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/178))

---

## [1.4.11] - 2026-07-06

### Fixed

- **Mobile dashboard UX** — nowrap date columns and responsive table columns; stacked overview greeting; popover width caps for notifications, filters, and profile menu (dropdown closes after item selection); full-width open-issues severity on narrow viewports; compact top errors/events layout; issue title wrapping ([#173](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/173))
- **Overview bar chart flash** — defer Recharts mount until after layout so top errors/events bars no longer flash full-width on first paint ([#173](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/173))
- **Overview metrics window** — when time range is unselected, headline metrics, charts, and compare use a data-adaptive 7–90 day window (30-day fallback when empty) instead of ~840 days; event/error lists stay all-time ([#174](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/174))

### Changed

- Overview API returns `metricsSince`, `metricsUntil`, and `metricsDurationMs` for the resolved metrics window; dashboard docs updated ([#174](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/174))

---

## [1.4.9] - 2026-07-06

### Fixed

- **Cookies policy (mobile)** — mobile card layout and word wrapping for the IN SHORT callout; prevent horizontal overflow from the cookies table

## [1.4.8] - 2026-07-06

### Fixed

- **Marketing site (mobile)** — responsive layout for nav, hero, pricing, SDKs, and footer; prevent horizontal overflow on small viewports
- **Docs (mobile)** — drawer navigation with body scroll lock; improved code blocks and article layout on narrow screens

---

## [1.4.7] - 2026-07-06

### Fixed

- **Dashboard (mobile)** — contain nav scope-picker overflow so the header stays within the viewport and the user menu remains visible
- **Dashboard (mobile)** — restore portaled `TimeRangePicker` popover so the Filter by date panel is not clipped on Overview and list pages

---

## [1.4.6] - 2026-07-06

### Fixed

- **Dashboard (mobile)** — compact top nav with scrollable scope pickers and tab bar; Overview greeting shows a short first name instead of a full email
- **Dashboard** — clamp long error titles in issue lists and open-incident cards (full message remains on error detail); collapse Filters & sort on small viewports; improve overflow handling on tables and page titles

---



## [1.4.5] - 2026-07-04

### Fixed

- **API** — CORS on `/ingest/*` reflects the request `Origin` (no credentials) so browser SDKs on customer domains can send authenticated ingest traffic; dashboard `/api/*` routes keep the configured allowlist with credentials

---

## [1.4.4] - 2026-07-04

### Changed

- **Docs** — README roadmap uses a compact, collapsible format with **Planned** vs **Exploring** tiers; Features table unchanged

### Added

- **Ops** — [RELEASE.md](docs/RELEASE.md): PATCH and docs hotfixes **should** be assigned to a GitHub milestone for audit trail (typically the active patch-line milestone)

---

## [1.4.3] - 2026-07-04

### Added

- **Ops** — Maintainer workflow for manual product update emails ([MARKETING-EMAIL.md](docs/MARKETING-EMAIL.md), [RELEASE.md](docs/RELEASE.md) step 8); `send-release-email.ts` adds `--help`, requires `--version` for live sends, and prints a CHANGELOG preview on dry-run

---



## [1.4.2] - 2026-07-03

### Added

- **Marketing email list** — `MarketingSubscriber` model with subscribe/unsubscribe API, footer and contact subscribe forms, registration opt-in (default on), privacy policy updates, and `scripts/send-release-email.ts` for manual release broadcasts via Resend
- **Social share banner** — official marketing banner at `/og-banner.png` (1024×409) for Open Graph, Twitter cards, and GitHub social preview
- **Ops** — Resend production setup runbook; production `/health` includes email provider status; `scripts/smoke-production.sh` asserts email configuration

### Changed

- **Marketing home** — Supported SDKs use brand SVG icons instead of emoji placeholders
- **Marketing footer** — Resources column links to doc hubs (SDK guides, dashboard guide) instead of individual SDK pages
- **Open Graph image** — replace dynamic `/opengraph-image` generator with static `/og-banner.png` marketing banner

### Fixed

- **API** — initialize Sentry on startup (`initSentryIfConfigured` in API entrypoint)
- **Dashboard** — allow optional `className` on Supported SDKs list items

### Database

After upgrading from v1.4.1, run:

```bash
pnpm --filter api exec prisma migrate deploy
```

New migrations in this release:

- `20260703140000_marketing_subscriber` — marketing email subscriber list with consent and unsubscribe tokens

---

## [1.4.1] - 2026-07-03

### Added

- **Release notes** — `/docs/releases` renders platform semver history from `CHANGELOG.md`
- **Marketing docs preview** — Platform release notes card on landing page
- **Google Analytics** — GA4 (`G-VL5GTNNCHH`) on hosted cloud after cookie consent

### Changed

- **Marketing home** — replace placeholder logo strip with Supported SDKs (React, Next.js, Vue, Nuxt, React Native, Node.js, NestJS)

### Fixed

- **Release notes parser** — render `Database` and `SDK compatibility` sections (migration commands, migration lists, SDK version notes) on `/docs/releases`
- **Dashboard Docker image** — copy `CHANGELOG.md` into the runner stage so `/docs/releases` can load it at runtime
- **Google Analytics** — resolve measurement id on the server; restore localStorage consent notifies GA; limit tracking to non-dashboard routes; guard null pathname; send SPA pageviews on client navigations; preserve gtag readiness after dashboard detours

---

## [1.4.0] - 2026-07-03

### Added

- **Docs** — Vue, NestJS, and Nuxt SDK guides on `/docs` plus matching repo markdown (`docs/sdk-vue.md`, `docs/sdk-nestjs.md`, `docs/sdk-nuxt.md`)
- **Ops** — `scripts/smoke-production.sh` for repeatable production smoke checks (#87)

### Changed

- **Hosted cloud docs** — production ingest URL documented as `api.telemetry-tracker.com`
- **Marketing docs** — SDK section tabs include Vue, Nuxt, and NestJS; version badge updated to v1.3.0; sitemap includes `/docs/hosted-cloud`

---

## [1.3.4] - 2026-07-03

### Fixed

- **Billing CTAs** — hide “Upgrade to Pro” when already on Pro; highlight the next applicable upgrade or Manage billing

---

## [1.3.3] - 2026-07-03

### Changed

- **Logo** — nav and brand components use the new `telemetry-logo.jpg` mark

---

## [1.3.2] - 2026-07-03

### Changed

- **Brand icons** — updated favicon, apple-touch-icon, Android chrome icons, and PWA manifest assets

---

## [1.3.1] - 2026-07-02

### Added

- **Hosted cloud docs** — `/docs/hosted-cloud` getting-started guide for telemetry-tracker.com
- **Open Graph image** — dynamic 1200×630 social preview at `/opengraph-image`

### Changed

- **SDK npm scope** — packages renamed from `@tacko/telemetry-*` to `@telemetry-tracker/core`, `@telemetry-tracker/next`, `@telemetry-tracker/node`, and `@telemetry-tracker/react-native` (v1.3.0 in-repo). Publish under `@telemetry-tracker/*` on npm; deprecate legacy `@tacko/*` names after publish.
- **Marketing & legal** — homepage features/hero mention alerting and source maps; Terms and Privacy tailored for official hosted cloud; alert quick action links to `/dashboard/alerts`

---

## [1.3.0] - 2026-07-02

### Added

- **Source maps v1** — persist `release` on errors; upload JSON source maps via `POST /api/project/source-maps`; server-side stack symbolication on error detail (`symbolicated_stack`); dashboard raw/symbolicated toggle; Settings → Source maps listing; per-plan artifact storage quotas (FREE 25 / PRO 250 / BUSINESS 2 500)

### Changed

- **`maintainer-review` on `develop`** — same gate as `main`: 0 human approvals; check auto-passes for @unjica PRs, requires maintainer approval for others

### Database

After upgrading from v1.2.x, run:

```bash
pnpm --filter api exec prisma migrate deploy
```

New migrations in this release:

- `20260703120000_error_release` — `release` column on `ErrorGroup` and `ErrorOccurrence`
- `20260703130000_source_map_artifacts` — source map storage keyed by project, app, release, and bundle URL

---

## [1.2.1] - 2026-06-28

### Changed

- **Official hosted cloud URL** — documentation and env examples now use [telemetry-tracker.com](https://telemetry-tracker.com) as the canonical dashboard domain (legacy `telemetry-tracker.tacko.io` redirects)

---

## [1.2.0] - 2026-07-01

### Added

- **Alerting v1** — per-project error spike and quota threshold rules, alert history, in-app bell + email delivery, and `/dashboard/alerts` settings UI
- **Bugbot review rules** — `.cursor/BUGBOT.md` (repo, API, dashboard, SDK) plus contributor docs for local `/review-bugbot` and GitHub integration

### Database

After upgrading from v1.1.0, run:

```bash
pnpm --filter api exec prisma migrate deploy
```

New migrations in this release:

- `20260702120000_project_alerts`
- `20260702130000_alert_event_href`

### SDK compatibility

- Platform v1.2.x works with `@telemetry-tracker/*` **>= 1.2.0** (no npm publish required for this release)

---

## [1.1.0] - 2026-07-01

### Added

- **Notifications v1** — in-app bell with read state, notification preferences, transactional email for billing/quota/team/error alerts, and email dedupe
- **Light theme** — dark (default), light, and system appearance; Appearance settings page
- **Flexible time ranges** — Sentry-style date picker and custom ranges across overview and list views
- **Dashboard load performance** — bootstrap API, streaming layout shell, and faster workspace resolution
- **Nav scope pickers** — rich project and app switchers with pinned/recent/search and health dots
- Overview performance indexes and chart/query scope fixes for time ranges

### Changed

- Overview metrics, charts, and list filters align on selected time range and `until` bounds
- Team invite and billing notification ids scoped for correct read state and email dedupe across orgs and re-invites

### Fixed

- Mark-all-read respects quiet-hours-hidden items and sidebar org/project scope
- Invite emails send on re-invite with rotated tokens; error-group emails send only after occurrence persistence
- Theme hydration on Appearance page; chart SSR colors match default dark theme

### Database

After upgrading from v1.0.0, run:

```bash
pnpm --filter api exec prisma migrate deploy
```

New migrations in this release:

- `20260628120000_overview_perf_indexes`
- `20260701120000_user_notification_preferences`
- `20260701130000_notification_read_and_email_log`
- `20260701140000_organization_invite_email_sent_at`
- `20260701150000_organization_invite_email_sent_token`

### SDK compatibility

- Platform v1.1.x works with `@telemetry-tracker/*` **>= 1.2.0** (no npm publish required for this release unless SDK APIs changed)

---

## [1.0.0] - 2026-06-26

First production-ready self-hosted release. See [docs/RELEASE.md#v100-2026-06-26](docs/RELEASE.md#v100-2026-06-26) for full notes.