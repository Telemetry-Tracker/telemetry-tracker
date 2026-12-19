import { createWebAnalytics } from "@telemetry-tracker/core/web-analytics";

// Exact paths only. Keep these route IDs in sync with TT project configuration.
export const TACKO_ROUTES = Object.freeze({
  "/": "home",
  "/handoff/deepseek-long-conversation-inactive-7-days": "guide_deepseek_7_days",
  "/handoff/deepseek-can-only-read-first-20-pages": "guide_deepseek_20_pages",
  "/handoff/pdf-token-counter": "pdf_token_counter",
  "/handoff/pdf-splitter": "pdf_splitter",
  "/handoff/rescue": "rescue",
});

export function createTackoPilot({ apiOrigin, projectId, enabled }) {
  const client = createWebAnalytics({ apiOrigin, projectId, enabled, routeIds: Object.values(TACKO_ROUTES) });
  // This is the last public label in this mounted page, not a visitor/session ID.
  let lastRouteId;
  return async function visit(pathname) {
    const routeId = Object.hasOwn(TACKO_ROUTES, pathname) ? TACKO_ROUTES[pathname] : undefined;
    if (!routeId) {
      lastRouteId = undefined;
      return "skipped";
    }
    if (lastRouteId === routeId) return "skipped";
    // Set before the asynchronous call so duplicate React effects do not double count.
    lastRouteId = routeId;
    const result = await client.recordPageView(routeId);
    if (result === "skipped" && lastRouteId === routeId) lastRouteId = undefined;
    return result;
  };
}
