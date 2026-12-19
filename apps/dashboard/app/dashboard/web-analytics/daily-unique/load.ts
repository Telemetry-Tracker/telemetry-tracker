import { dashboardApiFetch } from "@/lib/dashboard-api";
import type { AnalyticsWindow } from "../model";
import type { activeAnalyticsProject } from "../server";
import { dailyUniqueReportSchema, dailyUniqueSettingsSchema } from "./model";

type Project = NonNullable<Awaited<ReturnType<typeof activeAnalyticsProject>>>;

export function fetchDailyUnique(project: Project, query: "settings" | URLSearchParams, init?: RequestInit) {
  const suffix = query === "settings" ? "/settings" : `?${query.toString()}`;
  return dashboardApiFetch(`/api/v1/projects/${project.id}/daily-unique-visitors${suffix}`, init, {
    projectIdOverride: project.id, organizationIdOverride: project.organizationId,
  });
}

export async function loadDailyUniqueSettings(project: Project) {
  try {
    const response = await fetchDailyUnique(project, "settings");
    if (response.status === 401 || response.status === 403) return { state: "forbidden" } as const;
    if (response.status === 404) return { state: "unavailable" } as const;
    if (!response.ok) return { state: "error" } as const;
    return { state: "ready", settings: dailyUniqueSettingsSchema.parse(await response.json()) } as const;
  } catch { return { state: "error" } as const; }
}

export async function loadDailyUniqueReport(project: Project, window: AnalyticsWindow) {
  try {
    const response = await fetchDailyUnique(project, new URLSearchParams(window));
    if ([401, 403, 404].includes(response.status)) return { state: "unavailable" } as const;
    if (!response.ok) return { state: "error" } as const;
    const report = dailyUniqueReportSchema.parse(await response.json());
    if (report.from !== window.from || report.to !== window.to) return { state: "error" } as const;
    return { state: "ready", report } as const;
  } catch { return { state: "error" } as const; }
}
