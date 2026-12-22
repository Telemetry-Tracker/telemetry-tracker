"use server";

import { revalidatePath } from "next/cache";
import { WEB_ANALYTICS_SETTINGS_PATH, settingsMatch } from "./collection-settings";
import { activeAnalyticsProject, fetchAnalytics } from "./server";
import {
  WEB_ANALYTICS_PATH, settingsSchema, type AnalyticsSaveResult,
} from "./model";
import { analyticsSettingsValidator } from "./settings-validation";

export async function saveWebAnalyticsSettings(projectId: string, input: unknown, snapshot: unknown): Promise<AnalyticsSaveResult> {
  const validated = analyticsSettingsValidator.safeParse(input);
  const initial = analyticsSettingsValidator.safeParse(snapshot);
  if (!initial.success) return { ok: false, message: "Reload the page before changing these settings." };
  if (!validated.success) return { ok: false, message: validated.error.issues[0]?.message ?? "Check the origins and route details, then try again." };
  try {
    const project = await activeAnalyticsProject();
    if (!project || project.id !== projectId) {
      return { ok: false, message: "The active project changed. Reload this page before saving." };
    }
    // Check for changes from another open editor before replacing the allowlist. The API still authorizes each write.
    const currentResponse = await fetchAnalytics(project, "settings");
    if ([401, 403, 404].includes(currentResponse.status)) return { ok: false, message: "Only an owner with access to this project can change Web Analytics settings." };
    if (!currentResponse.ok) return { ok: false, message: "Could not check the latest settings. Your changes have not been saved." };
    const current = settingsSchema.parse(await currentResponse.json());
    if (!current.canManageSettings) return { ok: false, message: "Only an owner with access to this project can change Web Analytics settings." };
    if (!settingsMatch(current, initial.data)) return { ok: false, message: "Settings changed in another editor. Reload and review before saving. Your draft has not been applied." };
    const response = await fetchAnalytics(project, "settings", {
      method: "PUT",
      body: JSON.stringify(validated.data),
      headers: { "Content-Type": "application/json" },
    });
    if (response.status === 401 || response.status === 403 || response.status === 404) {
      return { ok: false, message: "Only an owner with access to this project can change Web Analytics settings." };
    }
    if (response.status === 400) {
      return { ok: false, message: "The server rejected these settings. Check the exact origins and unique route IDs." };
    }
    if (!response.ok) return { ok: false, message: "Settings could not be saved. Try again." };
    const settings = settingsSchema.parse(await response.json());
    revalidatePath(WEB_ANALYTICS_PATH);
    revalidatePath(WEB_ANALYTICS_SETTINGS_PATH);
    return { ok: true, settings };
  } catch {
    return { ok: false, message: "Settings could not be saved. Try again." };
  }
}
