"use server";

import { revalidatePath } from "next/cache";
import { WEB_ANALYTICS_SETTINGS_PATH } from "../collection-settings";
import { WEB_ANALYTICS_PATH } from "../model";
import { SERVER_COUNTS_PATH } from "../server/model";
import { activeAnalyticsProject } from "../server";
import { fetchDailyUnique, loadDailyUniqueSettings } from "./load";
import { dailyUniqueSettingsInputSchema, dailyUniqueSettingsSchema, type DailyUniqueSaveResult } from "./model";

export async function saveDailyUniqueSettings(projectId: string, value: unknown): Promise<DailyUniqueSaveResult> {
  const input = dailyUniqueSettingsInputSchema.safeParse(value);
  if (!input.success) return { ok: false, message: "Specify whether collection should be enabled." };
  try {
    const project = await activeAnalyticsProject();
    if (!project || project.id !== projectId) return { ok: false, message: "The active project changed. Reload before saving." };
    const current = await loadDailyUniqueSettings(project);
    if (current.state !== "ready" || !current.settings.canManageSettings) return { ok: false, message: "Only a project owner can change these settings." };
    if (input.data.enabled && !current.settings.available) return { ok: false, message: "This installation has not approved collection for this project." };
    const response = await fetchDailyUnique(project, "settings", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input.data),
    });
    if ([401, 403, 404].includes(response.status)) return { ok: false, message: "Collection settings are unavailable or your access changed. Reload to check." };
    if (!response.ok) return { ok: false, message: "Could not save this setting. Try again." };
    const settings = dailyUniqueSettingsSchema.parse(await response.json());
    revalidatePath(WEB_ANALYTICS_SETTINGS_PATH);
    revalidatePath(WEB_ANALYTICS_PATH);
    revalidatePath(SERVER_COUNTS_PATH);
    return { ok: true, settings };
  } catch { return { ok: false, message: "Could not save this setting. Reload to check its current state." }; }
}
