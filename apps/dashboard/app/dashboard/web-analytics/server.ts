import { dashboardApiFetch } from "@/lib/dashboard-api";
import { parseDashboardApiResourceId } from "@/lib/dashboard-api-url";
import { getDashboardWorkspaceForRequest } from "@/lib/dashboard-workspace-request";
import { reportSchema, settingsSchema, webAnalyticsWindow, type AnalyticsWindow, type WebAnalyticsRange } from "./model";

export async function activeAnalyticsProject() {
  const workspace = await getDashboardWorkspaceForRequest();
  const id = parseDashboardApiResourceId(workspace.effectiveProjectId);
  const project = workspace.projects.find((item) => item.id.toLowerCase() === id);
  return id && project ? { id, name: project.name, organizationId: project.organizationId } : null;
}

type AnalyticsProject = NonNullable<Awaited<ReturnType<typeof activeAnalyticsProject>>>;
export async function fetchAnalytics(project: AnalyticsProject, section: "settings" | URLSearchParams, init?: RequestInit) {
  const suffix = section === "settings" ? "/settings" : `?${section.toString()}`;
  return dashboardApiFetch(`/api/v1/projects/${project.id}/web-analytics${suffix}`, init, {
    projectIdOverride: project.id,
    organizationIdOverride: project.organizationId,
  });
}

export async function loadWebAnalytics(range: WebAnalyticsRange, window?: AnalyticsWindow, expectedProjectId?: string) {
  try {
    const project = await activeAnalyticsProject();
    if (!project || (expectedProjectId && project.id !== expectedProjectId.toLowerCase())) return { state: "noProject" } as const;

    const res = await fetchAnalytics(project, "settings");
    if (res.status === 401 || res.status === 403 || res.status === 404) {
      return { state: "forbidden", project } as const;
    }
    if (!res.ok) return { state: "failure", project } as const;

    const settings = settingsSchema.parse(await res.json());
    const base = { project, settings };

    if (!settings.enabled) return { state: "disabled", ...base } as const;

    try {
      const report = await fetchAnalytics(project, new URLSearchParams(window ?? webAnalyticsWindow(range)));
      if (!report.ok) return { state: "reportFailure", ...base } as const;
      return { state: "ready", ...base, report: reportSchema.parse(await report.json()) } as const;
    } catch {
      return { state: "reportFailure", ...base } as const;
    }
  } catch {
    return { state: "failure" } as const;
  }
}
