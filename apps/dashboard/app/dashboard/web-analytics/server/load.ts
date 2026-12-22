import { dashboardApiFetch } from "@/lib/dashboard-api";
import { activeAnalyticsProject } from "../server";
import { webAnalyticsWindow, type AnalyticsWindow, type WebAnalyticsRange } from "../model";
import { reportSchema, settingsSchema } from "./model";

type Project = NonNullable<Awaited<ReturnType<typeof activeAnalyticsProject>>>;
export function fetchServerCounts(project: Project, suffix: "/settings" | "/credential" | URLSearchParams, init?: RequestInit) {
  const section = typeof suffix === "string" ? suffix : `/report?${suffix.toString()}`;
  return dashboardApiFetch(`/api/v1/projects/${project.id}/server-request-counts${section}`, init, {
    projectIdOverride: project.id, organizationIdOverride: project.organizationId,
  });
}

export async function loadServerCounts(range: WebAnalyticsRange, window?: AnalyticsWindow, expectedProjectId?: string) {
  try {
    const project = await activeAnalyticsProject();
    if (!project || (expectedProjectId && project.id !== expectedProjectId.toLowerCase())) return { state: "noProject" } as const;

    const res = await fetchServerCounts(project, "/settings");
    if ([401, 403, 404].includes(res.status)) return { state: "forbidden", project } as const;
    if (!res.ok) return { state: "failure", project } as const;
    const settings = settingsSchema.parse(await res.json());
    const base = { project, settings };

    try {
      const report = await fetchServerCounts(project, new URLSearchParams(window ?? webAnalyticsWindow(range)));
      if (!report.ok) return { state: "reportFailure", ...base } as const;
      return { state: "ready", ...base, report: reportSchema.parse(await report.json()) } as const;
    } catch { return { state: "reportFailure", ...base } as const; }
  } catch { return { state: "failure" } as const; }
}
