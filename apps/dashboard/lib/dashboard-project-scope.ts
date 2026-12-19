export const PROJECT_SCOPE_QUERY = "projectScope";
export const ALL_PROJECTS = "all";
export const WORKSPACE_OVERVIEW_PATH = "/dashboard/overview";
const analyticsPaths = new Set(["/dashboard/web-analytics", "/dashboard/web-analytics/server"]);

export function showsProjectScope(path: string) {
  return path === WORKSPACE_OVERVIEW_PATH || analyticsPaths.has(path);
}
export function isWebAnalyticsScopePath(path: string) { return analyticsPaths.has(path); }
export function isAllProjects(value: unknown) { return value === ALL_PROJECTS; }
export function hasAllProjectsQuery(path: string, search: { toString(): string }) {
  const values = new URLSearchParams(search.toString()).getAll(PROJECT_SCOPE_QUERY);
  return showsProjectScope(path) && values.length === 1 && isAllProjects(values[0]);
}
export function projectScopeHref(path: string, search: { toString(): string }, all: boolean) {
  const params = new URLSearchParams(search.toString());
  for (const key of ["app", "environment", "platform", "release", "errorsPage", "eventsPage", PROJECT_SCOPE_QUERY]) params.delete(key);
  if (all && showsProjectScope(path)) params.set(PROJECT_SCOPE_QUERY, ALL_PROJECTS);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
