import { getCookieConsentChoiceFromCookies } from "@/lib/cookie-consent-server";
import { isValidDashboardProjectId } from "@/lib/dashboard-project";
import { dashboardApiFetch } from "@/lib/dashboard-api";

export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  // Browser writes are same-origin only; proxy ingress can use an internal request URL.
  if (!origin || (fetchSite !== "same-origin" && origin !== new URL(request.url).origin)) {
    return new Response(null, { status: 403 });
  }
  if (await getCookieConsentChoiceFromCookies() !== "accepted") {
    return new Response(null, { status: 204 });
  }
  const input: unknown = await request.json().catch(() => null);
  const step = typeof input === "object" && input && "step" in input ? input.step : null;
  const projectId = typeof input === "object" && input && "projectId" in input ? input.projectId : null;
  if (typeof projectId !== "string" || !isValidDashboardProjectId(projectId)) return new Response(null, { status: 400 });
  if (typeof step !== "string" || step.length > 32) return new Response(null, { status: 400 });
  const result = await dashboardApiFetch("/api/project/onboarding-step", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ step }),
  }, { projectIdOverride: projectId });
  return new Response(null, { status: result.status });
}
