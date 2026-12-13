"use server";
import { dashboardApiFetch } from "@/lib/dashboard-api";
import { parseDashboardApiResourceId } from "@/lib/dashboard-api-url";

export async function checkInAction(method: "GET" | "POST" | "PATCH" | "DELETE", id = "", action = "", body?: unknown) {
  const monitorId = id ? parseDashboardApiResourceId(id) : null;
  if (id && !monitorId) throw new Error("Invalid monitor");
  let suffix: string;
  switch (action) {
    case "": suffix = ""; break;
    case "pause": suffix = "/pause"; break;
    case "resume": suffix = "/resume"; break;
    case "rotate-token": suffix = "/rotate-token"; break;
    case "checkins": suffix = "/checkins"; break;
    default: throw new Error("Invalid action");
  }
  if (suffix && !monitorId) throw new Error("Invalid monitor");
  const response = await dashboardApiFetch(`/api/project/checkin-monitors${monitorId ? `/${encodeURIComponent(monitorId)}` : ""}${suffix}`, {
    method,
    ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = response.status >= 500 ? "Could not reach Check-ins. Try again." : data?.error ?? "Check-in request failed";
    throw Object.assign(new Error(error), { field: typeof data?.field === "string" ? data.field : undefined });
  }
  return data;
}

export async function saveCheckInAction(id: string | null, body: unknown) {
  try {
    await checkInAction(id ? "PATCH" : "POST", id ?? "", "", body);
    return { ok: true } as const;
  } catch (error) {
    const field = error instanceof Error && "field" in error && typeof error.field === "string" ? error.field : undefined;
    return { ok: false, field, error: error instanceof Error && "field" in error ? error.message : "Could not save the monitor. Try again." } as const;
  }
}
