# Server HTTP document counts

This is a distinct optional Web Analytics source for TT web projects. It counts eligible HTML responses finished at the publisher's producer, **not visitors, users, sessions, events, or opt-in browser pageviews**. Reports do not combine these metrics. TT does not capture individual visits for this feature. A site with an origin counter only sees documents that reached that origin: CDN hits, client-side navigation and browser rendering are outside its scope; bots and real HTML prefetch can count on a strict producer.

## Setup and controls

The API installation must explicitly set `TT_SERVER_REQUEST_COUNTS_ENABLED=true`; unset or any other value blocks intake and prevents owner activation/token generation. Collection is additionally off on each project until an organization owner sets allowed labels and explicitly enables it. A member can read retained reports while collection is paused. Use **Web Analytics → Server document requests** to configure up to 50 distinct coarse route labels and generate a dedicated machine key. No platform or publisher is hardcoded. Copy the key once to the producer's server secret store; never put it in JavaScript, an SDK ingest key, a URL, a deployment log, or a public settings file. Rotate or revoke separately. Only the key's digest is stored; the key cannot send events or browser pageviews, access the dashboard, or affect another project.

Disabling a project or the installation immediately blocks new writes (once the relevant configuration is live); existing retained counts remain reportable. No automatic publisher integration is enabled, and no new service is required. Review the publisher's legal basis and related ePrivacy obligations independently before setting up collection. Verify edge/host/diagnostic access logging separately: TT intake skips app HTTP diagnostics, CORS and request instrumentation for this path, but it doesn't govern the web host, proxies or third-party access logs.

## Producer protocol

Send `POST /api/v1/server-request-counts/batch` over HTTPS with `Authorization: Bearer TTDOC1.<project-uuid>.<secret>` and `Content-Type: application/json`. Do not send query, Cookie, Origin, Referer, raw URLs, request IDs, IP addresses, browser/UA metadata, visitor identifiers, or per-view timestamps. The day is UTC, from today through the preceding two days. The receiver derives the project from the dedicated credential, not the body. Example:

```json
{"day":"2026-12-19","batchId":"7d6c7fce-fab8-4e31-bfb0-2d1521eae933","counts":[{"routeId":"home","count":19},{"routeId":"docs","count":7}]}
```

Generate the random UUID v4 **once per aggregate flush**, never per HTTP request. Submit one entry per exact configured route ID, counts 1–100,000, no duplicate labels, no extra fields, at most 50 entries and 8 KiB. Route IDs match `[a-z0-9][a-z0-9_-]{0,63}`; a URL is not an allowed label. On transport errors, 429 (honor Retry-After) or retryable 5xx, retry the same immutable batch with backoff and bounded queue; the API accepts a first or identical replay as `204`, returns `409` for conflicting content using an existing ID, `401` for missing/invalid/revoked key, and `403` for a disabled project or unconfigured labels. A disabled installation returns `404`. Counts and receipt insert share a database transaction; identical concurrent retries do not increment twice. A best-effort in-memory publisher can still lose observations on a restart before acknowledgment/flush, and should not claim exact edge coverage. Production intake also needs deployment-level rate and quota review; app limiters are per process (120 attempts/minute global, 12 valid scoped batches/minute/project).

## Retention and separation

TT retains only daily counts by project/day/label and a separate digest receipt per accepted batch. The daily deletion cutoff is 90 UTC days; receipt cutoff is seven UTC days to cover the shorter retry window and in-flight midnight requests. The existing retention job sweeps both independently and leaving the mode off does not bypass cleanup. Configure and monitor that job before enabling production. Browser analytics uses separate tables, route settings and counters and has unchanged rules. Server totals are reportable only within the retention range; date filtering never merges other sources.
