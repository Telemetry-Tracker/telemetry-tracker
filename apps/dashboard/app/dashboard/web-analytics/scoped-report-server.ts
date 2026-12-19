import { z } from "zod";
import { dashboardApiFetch } from "@/lib/dashboard-api";
import { activeAnalyticsProject } from "./server";
import { hourlyReportSchema } from "./hourly-model";
import { appendScope, scopeMatches, scopeMetaSchema, type ScopeSelectors } from "./scope-model";
import type { AnalyticsWindow } from "./model";
import type { Measurement } from "./measurement";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const count = z.number().int().nonnegative().safe();
const label = z.object({ id:z.string(), label:z.string(), category:z.string() });
const common = { from: date, to: date, retentionDays: z.literal(90), scope: scopeMetaSchema };
const browser = z.object({
  ...common, totalPageviews: count.nullable(), days: z.array(z.object({ date, pageviews: count.nullable() })).max(90),
  routes: z.array(label.extend({ pageviews: count })),
});
const server = z.object({
  ...common, totals: z.object({ documentRequests: count.nullable() }),
  daily: z.array(z.object({ day: date, documentRequests: count.nullable() })).max(90),
  routes: z.array(label.extend({ documentRequests: count })),
});
const scopedHourly = z.intersection(hourlyReportSchema, z.object({ scope: scopeMetaSchema }));

async function loadSource(project: NonNullable<Awaited<ReturnType<typeof activeAnalyticsProject>>>,
  source: Measurement, scope: ScopeSelectors, window: AnalyticsWindow | "hourly") {
  try {
    const resource = source === "browser" ? "web-analytics" : "server-request-counts";
    const path = window === "hourly" ? "/hourly" : source === "server" ? "/report" : "";
    const query = appendScope(new URLSearchParams(window === "hourly" ? undefined : window), scope);
    const response = await dashboardApiFetch(`/api/v1/projects/${project.id}/${resource}${path}?${query}`, undefined, {
      projectIdOverride:project.id, organizationIdOverride:project.organizationId,
    });
    if (response.status === 401 || response.status === 403) return { state: "forbidden" } as const;
    if (!response.ok) return { state: "unavailable" } as const;
    const value = await response.json();
    if (window === "hourly") {
      const hourly = scopedHourly.parse(value);
      if (!scopeMatches(hourly.scope, scope) || (hourly.total !== null) !== hourly.scope.observed) return { state: "unavailable" } as const;
      return { state: "ready", hourly, scope: hourly.scope, total: hourly.total } as const;
    }
    const daily = source === "browser" ? browser.parse(value) : server.parse(value);
    const total = "totalPageviews" in daily ? daily.totalPageviews : daily.totals.documentRequests;
    if (!scopeMatches(daily.scope, scope) || daily.from !== window.from || daily.to !== window.to || (total !== null) !== daily.scope.observed) return { state: "unavailable" } as const;
    return { state: "ready", scope:daily.scope, total, daily:{
      from: daily.from, to: daily.to,
      points:"days" in daily ? daily.days.map(row => ({date:row.date,count:row.pageviews})) : daily.daily.map(row=>({date:row.day,count:row.documentRequests})),
      routes:daily.routes.map(row => ({ id:row.id,label:row.label,category:row.category,count:"pageviews" in row ? row.pageviews : row.documentRequests })),
    } } as const;
  } catch {
    // Older APIs can return the ordinary project report for an unfamiliar query. Never display it under a selected filter.
    return { state: "unavailable" } as const;
  }
}
export async function loadScopedAnalytics(scope: ScopeSelectors, window: AnalyticsWindow | "hourly") {
  try {
    const project = await activeAnalyticsProject();
    if (!project) return null;
    const [browserResult, serverResult] = await Promise.all([
      loadSource(project, "browser", scope, window), loadSource(project, "server", scope, window),
    ]);
    return { project, browser: browserResult, server: serverResult };
  } catch { return null; }
}
