import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { saveWebAnalyticsSettings } from "./actions";
import { saveServerCountSettings, updateServerCountCredential } from "./server/actions";
import { activeAnalyticsProject, fetchAnalytics } from "./server";
import { fetchServerCounts } from "./server/load";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("./server", () => ({ activeAnalyticsProject: vi.fn(), fetchAnalytics: vi.fn() }));
vi.mock("./server/load", () => ({ fetchServerCounts: vi.fn() }));

const project = { id: "00000000-0000-4000-8000-000000000001", name: "Synthetic fixture", organizationId: "00000000-0000-4000-8000-000000000002" };
const home = { id: "home", label: "Homepage", category: "Website" };
const guides = { id: "guides", label: "Guides", category: "Website" };
const server = { enabled: true, routes: [home] };
const browser = { ...server, allowedOrigins: ["https://example.com"] };
const serverConfig = { ...server, available: true, canManageSettings: true, tokenConfigured: true };
const browserConfig = { ...browser, canManageSettings: true, retentionDays: 90 };
beforeEach(() => { vi.mocked(activeAnalyticsProject).mockResolvedValue(project); });
afterEach(() => { vi.resetAllMocks(); });

describe("settings actions", () => {
  it("denies writes and credential changes when the active project changed", async () => {
    expect(await saveWebAnalyticsSettings(project.organizationId, browser, browser)).toMatchObject({ ok: false });
    expect(await saveServerCountSettings(project.organizationId, server, server)).toMatchObject({ ok: false });
    expect(await updateServerCountCredential(project.organizationId, "rotate")).toMatchObject({ ok: false });
    expect(fetchAnalytics).not.toHaveBeenCalled();
    expect(fetchServerCounts).not.toHaveBeenCalled();
  });

  it("refuses a stale browser or server draft before the PUT, keeping newer routes", async () => {
    vi.mocked(fetchAnalytics).mockResolvedValue(Response.json({ ...browserConfig, routes: [home, guides] }));
    vi.mocked(fetchServerCounts).mockResolvedValue(Response.json({ ...serverConfig, routes: [home, guides] }));
    expect(await saveWebAnalyticsSettings(project.id, { ...browser, enabled: false }, browser)).toMatchObject({ ok: false, message: expect.stringContaining("changed in another editor") });
    expect(await saveServerCountSettings(project.id, { ...server, enabled: false }, server)).toMatchObject({ ok: false, message: expect.stringContaining("changed in another editor") });
    expect(fetchAnalytics).toHaveBeenCalledExactlyOnceWith(project, "settings");
    expect(fetchServerCounts).toHaveBeenCalledExactlyOnceWith(project, "/settings");
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("does not submit a write for a viewer, and credential operations are denied by API permission", async () => {
    vi.mocked(fetchAnalytics).mockResolvedValue(Response.json({ ...browserConfig, canManageSettings: false }));
    vi.mocked(fetchServerCounts).mockResolvedValueOnce(Response.json({ ...serverConfig, canManageSettings: false })).mockResolvedValueOnce(new Response(null, { status: 403 }));
    expect(await saveWebAnalyticsSettings(project.id, browser, browser)).toMatchObject({ ok: false, message: expect.stringContaining("Only an owner") });
    expect(await saveServerCountSettings(project.id, server, server)).toMatchObject({ ok: false, message: expect.stringContaining("Only an owner") });
    expect(await updateServerCountCredential(project.id, "rotate")).toMatchObject({ ok: false, message: expect.stringContaining("Only an owner") });
    expect(fetchAnalytics).toHaveBeenCalledExactlyOnceWith(project, "settings");
    expect(fetchServerCounts).toHaveBeenNthCalledWith(1, project, "/settings");
    expect(fetchServerCounts).toHaveBeenNthCalledWith(2, project, "/credential", { method: "POST" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("preserves API payload shapes and strips a hypothetical token from settings responses", async () => {
    const next = { ...server, routes: [home, guides] };
    vi.mocked(fetchServerCounts).mockResolvedValueOnce(Response.json(serverConfig)).mockResolvedValueOnce(Response.json({ ...serverConfig, ...next, token: "not-settings" }));
    const result = await saveServerCountSettings(project.id, next, server);
    expect(result).toEqual({ ok: true, settings: { ...serverConfig, ...next } });
    expect(fetchServerCounts).toHaveBeenNthCalledWith(2, project, "/settings", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next),
    });
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard/settings/web-analytics");
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard/web-analytics/server");
  });
});
