import { dashboardApiFetch } from "@/lib/dashboard-api";
import type { activeAnalyticsProject } from "../../../web-analytics/server";
import { scopeMappingsSchema } from "./model";

type Project = NonNullable<Awaited<ReturnType<typeof activeAnalyticsProject>>>;

export function fetchScopeMappings(project: Project, init?: RequestInit) {
  return dashboardApiFetch(`/api/v1/projects/${project.id}/web-analytics/scope-settings`, init, {
    projectIdOverride: project.id, organizationIdOverride: project.organizationId,
  });
}

export async function loadScopeMappings(project: Project) {
  try {
    const response = await fetchScopeMappings(project);
    if (response.status === 401 || response.status === 403) return { state: "forbidden" } as const;
    if (response.status === 404) return { state: "unavailable" } as const;
    if (!response.ok) return { state: "failure" } as const;
    return { state: "ready", mappings: scopeMappingsSchema.parse(await response.json()) } as const;
  } catch { return { state: "failure" } as const; }
}
