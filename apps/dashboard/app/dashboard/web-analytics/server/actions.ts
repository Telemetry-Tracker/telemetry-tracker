"use server";

import { revalidatePath } from "next/cache";
import { WEB_ANALYTICS_SETTINGS_PATH, settingsMatch } from "../collection-settings";
import { activeAnalyticsProject } from "../server";
import { fetchServerCounts } from "./load";
import { credentialSchema, SERVER_COUNTS_PATH, settingsInputSchema, settingsSchema, type ServerCountSettings } from "./model";

type Failure = { ok: false; message: string };

export async function saveServerCountSettings(projectId: string, value: unknown, snapshot: unknown): Promise<Failure | { ok: true; settings: ServerCountSettings }> {
  const input = settingsInputSchema.safeParse(value);
  const initial = settingsInputSchema.safeParse(snapshot);
  if (!initial.success) return { ok: false, message: "Reload the page before changing these settings." };
  if (!input.success) return { ok: false, message: "Check that route IDs are unique, labels are valid, and at least one route is present when collection is enabled." };
  try {
    const project = await activeAnalyticsProject();
    if (!project || project.id !== projectId) return { ok: false, message: "The active project changed. Reload before saving." };
    // Check for changes from another open editor. The API still authorizes each write.
    const currentResponse = await fetchServerCounts(project, "/settings");
    if ([401, 403, 404].includes(currentResponse.status)) return { ok: false, message: "Only an owner with access to this project can change collection settings." };
    if (!currentResponse.ok) return { ok: false, message: "Could not check the latest settings. Your changes have not been saved." };
    const current = settingsSchema.parse(await currentResponse.json());
    if (!current.canManageSettings) return { ok: false, message: "Only an owner with access to this project can change collection settings." };
    if (!settingsMatch(current, initial.data)) return { ok: false, message: "Settings changed in another editor. Reload and review before saving. Your draft has not been applied." };
    const res = await fetchServerCounts(project, "/settings", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input.data),
    });
    if ([401, 403, 404].includes(res.status)) return { ok: false, message: "Only an owner with access to this project can change collection settings." };
    if (!res.ok) return { ok: false, message: "Settings could not be saved. Check collection availability and the allowed route details." };
    const settings = settingsSchema.parse(await res.json());
    revalidatePath(SERVER_COUNTS_PATH);
    revalidatePath(WEB_ANALYTICS_SETTINGS_PATH);
    return { ok: true, settings };
  } catch { return { ok: false, message: "Settings could not be saved. Try again." }; }
}

export async function updateServerCountCredential(projectId: string, operation: "rotate" | "revoke"): Promise<Failure | { ok: true; token?: string }> {
  if (operation !== "rotate" && operation !== "revoke") return { ok: false, message: "Unknown credential operation." };
  try {
    const project = await activeAnalyticsProject();
    if (!project || project.id !== projectId) return { ok: false, message: "The active project changed. Reload before changing credentials." };
    const res = await fetchServerCounts(project, "/credential", { method: operation === "rotate" ? "POST" : "DELETE" });
    if ([401, 403, 404].includes(res.status)) return { ok: false, message: "Only an owner with access to this project can change the credential." };
    if (!res.ok) return { ok: false, message: "The credential could not be changed. Try again." };
    const token = operation === "rotate" ? credentialSchema.parse(await res.json()).token : undefined;
    revalidatePath(SERVER_COUNTS_PATH);
    revalidatePath(WEB_ANALYTICS_SETTINGS_PATH);
    return token ? { ok: true, token } : { ok: true };
  } catch { return { ok: false, message: "The credential could not be changed. Reload to check its current state." }; }
}
