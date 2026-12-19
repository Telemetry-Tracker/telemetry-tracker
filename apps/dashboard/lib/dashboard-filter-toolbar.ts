import { hasAllProjectsQuery } from "./dashboard-project-scope";

const filterablePaths = new Set([
  "/dashboard/overview", "/dashboard/errors", "/dashboard/events", "/dashboard/search",
  "/dashboard/sessions", "/dashboard/visits", "/dashboard/performance", "/dashboard/releases",
]);

/** Display only where an App/Env choice is consumed by the page's query. */
export function showsDashboardAppEnv(path: string, search: { toString(): string }) {
  const cleanPath = path.replace(/\/$/, "");
  return (filterablePaths.has(cleanPath) || /^\/dashboard\/errors\/[^/]+$/.test(cleanPath)) &&
    !hasAllProjectsQuery(cleanPath, search);
}
