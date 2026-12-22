/**
 * Anonymous page counts. This entry point is intentionally isolated from the
 * event/session SDK: no location, identifiers, timers, storage or auto-tracking.
 */
const COLLECT_PATH = "/api/v1/web-analytics/collect";
const PROJECT_ID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const ROUTE_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

export interface WebAnalyticsOptions<RouteId extends string = string> {
  /** TT API origin, e.g. https://api.example.com (no path or credentials). */
  apiOrigin: string;
  /** Public TT project UUID, never an ingest secret or key. */
  projectId: string;
  /** Identical to the site's route IDs configured in TT. */
  routeIds: readonly RouteId[];
  /** Site-owned policy, evaluated before every request. Only literal true permits tracking. */
  enabled: () => boolean;
}

export type WebAnalyticsResult = "accepted" | "skipped" | "failed";

export interface WebAnalytics<RouteId extends string = string> {
  /** Explicitly report one coarse route ID; never supply a URL or pathname. */
  recordPageView(routeId: RouteId): Promise<WebAnalyticsResult>;
}

function resolveCollector(apiOrigin: string): string {
  let url: URL;
  try {
    url = new URL(apiOrigin);
  } catch {
    throw new Error("Web analytics requires a valid API origin");
  }
  const localHttp = url.protocol === "http:" && LOOPBACK.has(url.hostname);
  if (
    (url.protocol !== "https:" && !localHttp) ||
    url.username || url.password || url.pathname !== "/" || url.search || url.hash
  ) {
    throw new Error("Web analytics requires an HTTPS API origin without a path, query, credentials or hash");
  }
  return new URL(COLLECT_PATH, url.origin).href;
}

export function createWebAnalytics<RouteId extends string>(
  options: WebAnalyticsOptions<RouteId>,
): WebAnalytics<RouteId> {
  const { apiOrigin, projectId, enabled } = options;
  if (typeof projectId !== "string" || !PROJECT_ID.test(projectId)) throw new Error("Web analytics requires a project UUID");
  if (typeof enabled !== "function") throw new Error("Web analytics requires an explicit enablement policy");
  const routeIds = new Set(options.routeIds);
  if (!routeIds.size || [...routeIds].some((id) => typeof id !== "string" || !ROUTE_ID.test(id))) {
    throw new Error("Web analytics requires non-empty, coarse route IDs");
  }

  const collector = resolveCollector(apiOrigin);

  return {
    async recordPageView(routeId) {
      if (!routeIds.has(routeId)) return "skipped";
      try {
        if (enabled() !== true) return "skipped";
      } catch {
        return "skipped";
      }
      try {
        const response = await globalThis.fetch(collector, {
          method: "POST",
          mode: "cors",
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
          keepalive: true,
          headers: { "Content-Type": "text/plain;charset=UTF-8" },
          body: JSON.stringify({ projectId, routeId }),
        });
        return response.status === 204 ? "accepted" : "failed";
      } catch {
        return "failed";
      }
    },
  };
}
