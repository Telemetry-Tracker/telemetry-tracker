# Browser page counts

The standalone `@telemetry-tracker/core/web-analytics` entry point records coarse page counts without installing the event, error, session or device SDK. It does not install a listener, read the page, or change browser history. No extra service or hosting is needed: use the API origin for your existing Telemetry Tracker deployment.

1. Enable Web Analytics for the intended TT project and configure that site's **exact** HTTPS browser origin and a small set of stable public route IDs. An alternate hostname such as `www.example.com` is a different origin; only allow it if it actually runs the client.
2. Install a release of `@telemetry-tracker/core` that exports this entry point. Until such a release exists, test only with a locally built package.
3. Create one client for each site/project configuration, with an explicit policy callback. Call it for each committed page navigation, using a fixed allowlisted label. Do not initialize the event SDK just for page counts.

```ts
import { createWebAnalytics } from "@telemetry-tracker/core/web-analytics";

const analytics = createWebAnalytics({
  apiOrigin: "https://api.example.com",
  projectId: "867d65da-f90d-44be-bddb-4efbce8eef14", // replace with this project's public UUID
  routeIds: ["home", "help"] as const,
  enabled: () => siteConsent.analyticsAllowed === true,
});

// In your router's post-commit hook, or once after the page is displayed:
void analytics.recordPageView("home");
```

- The project ID is public configuration, not an API key. Keep secrets server-side. The API origin must use HTTPS except in local loopback development.
- Use an explicit exact-path-to-ID map, or call the client with fixed route IDs at page boundaries. Never pass a browser URL, raw path, referrer, query, hash, customer ID, or dynamic page slug. Treat unknown and sensitive pages as untracked. The caller decides when a view occurs; the core does not deduplicate, track sessions or infer clicks.
- The only JSON fields are `projectId` and `routeId`. The client sends neither cookies nor referrer and stores no visitor ID. Browsers and infrastructure still see ordinary connection headers and IP at the network layer, and the API needs the origin for the allowlist. Restrict ingestion and access logs according to deployment policy.
- Network or non-204 results fail silently if the promise is ignored; the client does not retry, replay or queue consent-denied visits. `accepted` indicates an acknowledgement from the collector, not unique visitors or guaranteed inclusion in an aggregate. Your CSP must allow the TT API origin in `connect-src`. The receiver must allow the site's origin, including any loopback preview you intentionally configure.
- The site's consent/enablement policy is required; the SDK doesn't grant permission or modify the site's existing banner. Don't silently include the pilot in a non-consented analytics lane.

## No-build browser integration

If you do not use a package manager, send the same two-field request from site-owned JavaScript. Call it only after the view is displayed and your site's analytics policy explicitly allows it.

```js
function reportHomeView(policyAllowsAnalytics) {
  if (policyAllowsAnalytics !== true) return;
  return fetch("https://api.example.com/api/v1/web-analytics/collect", {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=UTF-8" },
    mode: "cors",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    keepalive: true,
    body: JSON.stringify({ projectId: "867d65da-f90d-44be-bddb-4efbce8eef14", routeId: "home" }),
  }).catch(() => undefined);
}
```

Replace the example API origin and public project ID. The route ID is the configured logical label, not a path or URL. Use your existing CSP and consent setup; this snippet installs no listeners and does not infer a view from navigation.

## Opt-in Tacko pilot (sample only)

[The sample](examples/tacko-web-analytics-pilot.mjs) maps six exact public paths to route IDs; nothing is sent for checkout, account, admin, arbitrary guides or query-derived data. Use the existing Tacko analytics consent state and an **independent feature flag, false by default**. Do not add a new banner, move hosts, use a live API key, or modify existing analytics. No production integration has been enabled by this sample.

For Next.js, copy the sample next to the existing analytics owner and call the returned function on the committed pathname. Gate the call on both the independent flag and the existing explicit consent state:

```tsx
const pathname = usePathname();
const allowed = analyticsPilotFlag && accepted === true;
// Configure once per mounted analytics owner; use a ref to expose current policy.
const allowedRef = useRef(false);
allowedRef.current = allowed;
const [visit] = useState(() => createTackoPilot({
  apiOrigin: configuredTTApiOrigin,
  projectId: configuredPublicTackoProjectId,
  enabled: () => allowedRef.current,
}));
useEffect(() => {
  if (pathname) void visit(pathname);
}, [pathname, allowed]);
```

Create this component only if the project ID and API origin have been configured. Next's `usePathname` excludes the query and hash; it's used only for the local lookup. The sample remembers only the last allowed route label in memory to avoid duplicate effects. It owns no global router state. With unknown, sensitive or excluded paths it sends nothing.

Pilot verification before activation: use a local fake collection endpoint and a fresh browser, confirm there is no request without consent/opt-in, inspect the exact two-field body on the allowlisted pages, visit unknown paths and sensitive query/hash cases, confirm neither cookies nor referrer accompany the request, and compare the page count with only the intended test views. Do not use production for these checks.

To roll back: switch only the Tacko pilot flag off and verify subsequent navigations transmit nothing. The project-side disable/allowlist removal also blocks ingestion. Existing Tacko analytics need not be changed. Already recorded aggregates are not removed by flipping a flag.
