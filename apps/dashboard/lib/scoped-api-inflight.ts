import { coalesceApiRequest } from "@/lib/api-inflight";
import { getDashboardOrganizationId } from "@/lib/dashboard-org";
import { getDashboardProjectCookie, getDashboardSessionId } from "@/lib/dashboard-project";

export async function coalesceScopedApiRequest<T>(
  path: string,
  projectId: string | null | undefined,
  organizationId: string | null,
  run: () => Promise<T>,
): Promise<T> {
  const [sessionId, effectiveOrgId, effectiveProjectId] = await Promise.all([
    getDashboardSessionId(),
    organizationId ?? getDashboardOrganizationId(),
    projectId === undefined ? getDashboardProjectCookie() : projectId,
  ]);
  return coalesceApiRequest(JSON.stringify([path, effectiveProjectId, effectiveOrgId, sessionId]), run);
}
