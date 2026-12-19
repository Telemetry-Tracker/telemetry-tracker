# Privacy-first Web Analytics

Web Analytics is a Telemetry Tracker module for measuring page views on websites. It is available on every project, regardless of organization or plan, and is off until the project owner enables it. It is distinct from the existing event, session, and error monitoring SDKs. It does not change plan prices or entitlements, use project ingestion API keys, or consume the existing ingest-unit quota.

## Set up a website project

1. Open a project in the Telemetry Tracker dashboard and select **Web Analytics**.
2. As organization owner, add the exact origins that serve your site (for example, `https://www.example.org` and `https://example.org` if both really serve pages). Use HTTPS except for local loopback development.
3. Define a finite set of route IDs with readable, non-personal labels and categories. A dynamic URL such as `/account/123?email=…` must **not** go to the collector. Either do not track it or map the route pattern explicitly to a coarse ID such as `account`. Do not put an actual path parameter, person, email address, or secret in a route ID, label, or category.
4. Configure the browser client with the project's visible ID and your Telemetry Tracker API URL. Never supply a private API key. Call it for confirmed page views using the configured route IDs. For client-side navigation, call it once per accepted route transition; do not track prefetches, failed navigations, or repeated component renders.
5. Enable analytics. Open an allowed page, then check today's count in the dashboard. UTC dates determine the day buckets.

Use the [browser SDK and Tacko.io pilot example](./sdk-web-analytics.md) for copy-ready integration and consent handling.

Signed-in users with project-wide read access can view the totals and top routes. Only the organization owner can enable analytics or change its origins and route list. Report data is not public.

## What this measures

- Daily page views and top configured routes, not unique visitors or sessions.
- Counts reflect accepted requests, not audited traffic. A reload is another page view; blockers, network errors, disabled collection, or rate limits can cause undercounting. Origins and rate limits reduce accidental cross-site inputs and abusive volume, but a public collector is not an authenticated user-action feed, and non-browser callers can spoof an origin.
- Route definitions and daily counters are project scoped. A stable route ID preserves its history when a page moves; choose a different ID when it becomes a different reporting concept. The dashboard lets you compare periods within the last 90 UTC days.

## Data handling

The browser sends only `projectId` and a configured `routeId`. The app uses the `Origin` header for the allowlist check. The client does not send credentials, analytics cookies, local or session storage identifiers, fingerprints, referrers, URL paths/queries/fragments, user properties, client dates, or persistent visitor IDs. Configure the browser request without a `Referer`, as the provided client does.

The collector increments an aggregate counter keyed by project, UTC date, and route. It does not persist individual events, IPs, browser/device data, or session data. Network intermediaries necessarily see connection metadata; reverse proxy, CDN, hosting, and security logs are separate and have their own settings and retention. Review those settings for your deployment rather than assuming this module suppresses all upstream logging.

The report excludes buckets older than 90 UTC days; the existing nightly retention job prunes expired analytics rows. No separate storage service or scheduled service is required. Switching collection off stops new counts; it does not immediately purge retained aggregate history. Document the feature in your site's privacy materials and use site-specific consent controls as appropriate. These engineering choices are not a blanket legal compliance guarantee.

## How it fits the architecture

The project UI and signed-in settings/report APIs share Telemetry Tracker's normal project authorization, not its legacy local unauthenticated read mode. Public collection is a separate, bounded Fastify route, with a stricter payload and route-specific CORS behavior. A Prisma/PostgreSQL aggregate table stores counters; it does not use or enrich the existing `Event`, `Session`, or error tables or issue project API keys. The existing retention runner cleans both systems according to their respective retention rules. This preserves current event alerting and billing behavior.

## Release and pilot checks

- Deploy the additive migration before deploying a build that uses it. Check the existing nightly retention job after deployment; do not add a new hosting service.
- Use an isolated test project to confirm that opted-out sites get no new counts, allowed and unlisted routes behave as intended, outsiders cannot access reports, and member permissions remain scoped to the project. Verify that only the configured label, UTC date, and totals appear in the report.
- Start the Tacko.io pilot only after the general module and rollout controls are verified. Enable only an allowlisted set of public pages (no checkout, account, admin, or free-text paths). Keep existing analytics in place during comparison. The first comparison is page views on the same pages and UTC days; do not compare this counter to unique visitor estimates.
- Roll back the pilot by disabling the website client and the project setting. Leave existing trackers and data untouched. Do not remove historical counters or roll back the database migration as part of a collection-only rollback.
