import { z } from "zod";
import { dashboardApiFetch } from "@/lib/dashboard-api";
import { parseDashboardApiResourceId } from "@/lib/dashboard-api-url";
import { getDashboardWorkspaceForRequest } from "@/lib/dashboard-workspace-request";
import type { AnalyticsWindow, WebAnalyticsReport } from "./model";

const utc = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const count = z.number().int().nonnegative().safe();
const projectRoute = z.object({
  projectId: z.string().uuid(), projectName: z.string(), id: z.string(), label: z.string(), category: z.string(),
});
export const workspaceReportSchema = z.object({
  from: utc, to: utc, retentionDays: z.literal(90), projectCount: count,
  browser: z.object({
    enabledProjects: count, totalPageviews: count,
    days: z.array(z.object({ date: utc, pageviews: count })).max(90),
    routes: z.array(projectRoute.extend({ pageviews: count })).max(25),
  }),
  server: z.object({
    enabledProjects: count, totals: z.object({ documentRequests: count }),
    daily: z.array(z.object({ day: utc, documentRequests: count })).max(90),
    routes: z.array(projectRoute.extend({ documentRequests: count })).max(25),
  }),
});
type WorkspaceReport = z.infer<typeof workspaceReportSchema>;

export async function activeAnalyticsWorkspace() {
  const workspace = await getDashboardWorkspaceForRequest();
  const id = parseDashboardApiResourceId(workspace.resolvedOrgId ?? "");
  if (!id) return null;
  const organization = workspace.organizations.find(item => item.id.toLowerCase() === id);
  return organization ? { id, name: organization.name, projects: workspace.projects.filter(p => p.organizationId.toLowerCase() === id) } : null;
}

export async function loadWorkspaceWebAnalytics(window: AnalyticsWindow) {
  let workspace: Awaited<ReturnType<typeof activeAnalyticsWorkspace>>;
  try { workspace = await activeAnalyticsWorkspace(); } catch { return { state: "failure" } as const; }
  if (!workspace) return { state: "noWorkspace" } as const;
  try {
    const response = await dashboardApiFetch(`/api/v1/organizations/${workspace.id}/web-analytics?${new URLSearchParams(window)}`, undefined, {
      organizationIdOverride: workspace.id,
      omitProjectHeader: true,
    });
    if (response.status === 401 || response.status === 403) return { state: "forbidden", workspace } as const;
    if (!response.ok) return { state: "failure", workspace } as const;
    const data = workspaceReportSchema.parse(await response.json());
    if (data.from !== window.from || data.to !== window.to) return { state: "failure", workspace } as const;
    return { state: "ready", workspace, report: data } as const;
  } catch {
    return { state: "failure", workspace } as const;
  }
}

export function workspaceChart(report: WorkspaceReport, source: "browser" | "server"): WebAnalyticsReport {
  const route = ({ id, label, category, projectId, projectName }: z.infer<typeof projectRoute>) => ({
    id: `${projectId}:${id}`, label, category: `${projectName} · ${category}`,
  });
  const { from, to, retentionDays } = report;
  if (source === "browser") return {
    from, to, retentionDays,
    totalPageviews: report.browser.totalPageviews, days: report.browser.days,
    routes: report.browser.routes.map(item => ({ ...route(item), pageviews: item.pageviews })),
  };
  return {
    from, to, retentionDays,
    totalPageviews: report.server.totals.documentRequests,
    days: report.server.daily.map(item => ({ date: item.day, pageviews: item.documentRequests })),
    routes: report.server.routes.map(item => ({ ...route(item), pageviews: item.documentRequests })),
  };
}
