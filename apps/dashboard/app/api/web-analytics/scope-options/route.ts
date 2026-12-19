import { dashboardApiFetch } from "@/lib/dashboard-api";
import { activeAnalyticsProject } from "@/app/dashboard/web-analytics/server";
import { scopeOptionsSchema } from "@/app/dashboard/web-analytics/scope-model";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const project = await activeAnalyticsProject();
    const requested = new URL(request.url).searchParams.get("project");
    if (!project || requested !== project.id) return new Response(null, { status: 404, headers });
    const result = await dashboardApiFetch(`/api/v1/projects/${project.id}/web-analytics/scope-options`, undefined, {
      projectIdOverride: project.id, organizationIdOverride: project.organizationId,
    });
    if (result.status === 401 || result.status === 403) return new Response(null, { status: 403, headers });
    if (!result.ok) return new Response(null, { status: 503, headers });
    return Response.json({ projectId: project.id, ...scopeOptionsSchema.parse(await result.json()) }, { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
