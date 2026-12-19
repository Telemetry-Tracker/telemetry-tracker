import { dashboardApiFetch } from "@/lib/dashboard-api";
import { activeAnalyticsProject } from "./server";
import { hourlyReportSchema } from "./hourly-model";
import type { Measurement } from "./measurement";

async function loadSource(project: NonNullable<Awaited<ReturnType<typeof activeAnalyticsProject>>>, source: Measurement) {
  try {
    const path = source === "browser" ? "web-analytics" : "server-request-counts";
    const res = await dashboardApiFetch(`/api/v1/projects/${project.id}/${path}/hourly`, undefined, {
      projectIdOverride: project.id,
      organizationIdOverride: project.organizationId,
    });
    if (res.status === 401 || res.status === 403) return { state: "forbidden" } as const;
    if (!res.ok) return { state: "failure" } as const;
    return { state: "ready", report: hourlyReportSchema.parse(await res.json()) } as const;
  } catch {
    return { state: "failure" } as const;
  }
}
export async function loadHourlyAnalytics() {
  try {
    const project = await activeAnalyticsProject();
    if (!project) return { state: "noProject" } as const;
    const [browser, server] = await Promise.all([loadSource(project, "browser"), loadSource(project, "server")]);
    if (browser.state === "forbidden" && server.state === "forbidden") return { state: "forbidden" } as const;
    return { state: "ready", project, browser, server } as const;
  } catch {
    return { state: "failure" } as const;
  }
}
