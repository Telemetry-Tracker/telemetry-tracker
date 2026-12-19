"use server";

import { revalidatePath } from "next/cache";
import { WEB_ANALYTICS_SETTINGS_PATH } from "../../../web-analytics/collection-settings";
import { WEB_ANALYTICS_PATH } from "../../../web-analytics/model";
import { SERVER_COUNTS_PATH } from "../../../web-analytics/server/model";
import { activeAnalyticsProject } from "../../../web-analytics/server";
import { fetchScopeMappings, loadScopeMappings } from "./load";
import { scopeMappingsMatch, scopeMappingsSchema, type ScopeSaveResult } from "./model";

export async function saveScopeMappings(projectId: string, value: unknown, snapshot: unknown): Promise<ScopeSaveResult> {
  const next = scopeMappingsSchema.safeParse(value);
  const original = scopeMappingsSchema.safeParse(snapshot);
  if (!next.success || !original.success) return { ok: false, message: "Check the approved sources and App/Environment labels. Reload if your sources changed." };
  try {
    const project = await activeAnalyticsProject();
    if (!project || project.id !== projectId) return { ok: false, message: "The active project changed. Reload before saving mappings." };
    const current = await loadScopeMappings(project);
    if (current.state === "forbidden") return { ok: false, message: "Only an organization owner can save these mappings." };
    if (current.state !== "ready") return { ok: false, message: "Could not check the latest mappings. Your draft has not been applied." };
    if (!scopeMappingsMatch(current.mappings, original.data)) return { ok: false, message: "Mappings changed in another editor. Reload and review before saving. Your draft has not been applied." };
    // The API revalidates the currently approved sources and owner role at save time.
    const response = await fetchScopeMappings(project, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next.data),
    });
    if ([401, 403, 404].includes(response.status)) return { ok: false, message: "Mappings are unavailable or your access changed. Reload to check." };
    if (response.status === 400) return { ok: false, message: "Only currently approved origins and route IDs can be mapped. Reload your settings before retrying." };
    if (!response.ok) return { ok: false, message: "Could not save your mappings. Your draft is still here." };
    const mappings = scopeMappingsSchema.parse(await response.json());
    revalidatePath(WEB_ANALYTICS_SETTINGS_PATH);
    revalidatePath(WEB_ANALYTICS_PATH);
    revalidatePath(SERVER_COUNTS_PATH);
    return { ok: true, mappings };
  } catch { return { ok: false, message: "Could not confirm these mappings. Reload to check their current state." }; }
}
