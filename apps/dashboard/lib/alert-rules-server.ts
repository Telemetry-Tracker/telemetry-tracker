import { dashboardApiFetch } from "@/lib/dashboard-api";
import { isAlertRuleRow, type AlertEventOptions, type AlertRuleRow } from "@/lib/alert-rules";

export async function fetchProjectAlertRules(): Promise<AlertRuleRow[]> {
  const res = await dashboardApiFetch("/api/project/alert-rules");
  if (!res.ok) return [];
  try {
    const data = (await res.json()) as { rules?: unknown };
    if (!Array.isArray(data.rules)) return [];
    return data.rules.filter(isAlertRuleRow);
  } catch {
    return [];
  }
}

export async function fetchAlertEventOptions(): Promise<AlertEventOptions> {
  const res = await dashboardApiFetch("/api/project/alert-event-options");
  if (res.ok) {
    try { return await res.json() as AlertEventOptions; } catch { /* leave empty */ }
  }
  return { apps: [], events: [] };
}
