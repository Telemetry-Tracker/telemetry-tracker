import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Page from "./page";
import { activeAnalyticsProject, fetchAnalytics } from "../../web-analytics/server";
import { fetchServerCounts } from "../../web-analytics/server/load";
import { saveServerCountSettings, updateServerCountCredential } from "../../web-analytics/server/actions";
import { settingsNavGroups } from "@/app/components/dashboard/settings/SettingsNav";

import { loadScopeMappings } from "./scope/load";
import { fetchDashboardNavScope } from "@/lib/dashboard-workspace-request";
vi.mock("./scope/load", () => ({ loadScopeMappings: vi.fn() }));
vi.mock("@/lib/dashboard-workspace-request", () => ({ fetchDashboardNavScope: vi.fn() }));

vi.mock("../../web-analytics/server", () => ({ activeAnalyticsProject: vi.fn(), fetchAnalytics: vi.fn() }));
vi.mock("../../web-analytics/server/load", () => ({ fetchServerCounts: vi.fn() }));
vi.mock("../../web-analytics/server/actions", () => ({ saveServerCountSettings: vi.fn(), updateServerCountCredential: vi.fn() }));

const project = { id: "00000000-0000-4000-8000-000000000001", name: "Synthetic fixture", organizationId: "00000000-0000-4000-8000-000000000002" };
const routes = Array.from({ length: 111 }, (_, i) => ({ id: `document_${String(i + 1).padStart(3, "0")}`, label: `Public document ${i + 1}`, category: i % 2 ? "Guides" : "Tools" }));
const browserConfig = { enabled: true, allowedOrigins: ["https://example.com"], routes: routes.slice(0, 8), canManageSettings: true, retentionDays: 90 };
const serverConfig = { available: true, enabled: true, canManageSettings: true, tokenConfigured: true, routes };
const token = `TTDOC1.${project.id}.${"x".repeat(43)}`;

async function show() { return render(await Page({ searchParams: Promise.resolve({ project: project.id }) })); }
const getServer = () => within(screen.getByRole("region", { name: "Server document request collection settings" }));

beforeEach(() => {
  // jsdom does not implement native modal behavior; loopback Chromium covers that independently.
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  vi.mocked(activeAnalyticsProject).mockResolvedValue(project);
  vi.mocked(loadScopeMappings).mockResolvedValue({ state: "ready", mappings: { browser: [], server: [] } });
  vi.mocked(fetchDashboardNavScope).mockResolvedValue({ apps: ["Website"], environments: ["production"] });
  vi.mocked(fetchAnalytics).mockResolvedValue(Response.json(browserConfig));
  vi.mocked(fetchServerCounts).mockResolvedValue(Response.json(serverConfig));
});

afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("dedicated Web Analytics settings", () => {
  it("is discoverable from Settings and does not fetch reports or expose a credential", async () => {
    expect(settingsNavGroups(false).flatMap((group) => group.items)).toContainEqual({ href: "/dashboard/settings/web-analytics", label: "Web Analytics" });
    await show();
    expect(screen.getByRole("link", { name: "Back to Web Analytics" }).getAttribute("href")).toBe("/dashboard/web-analytics");
    expect(fetchAnalytics).toHaveBeenCalledExactlyOnceWith(project, "settings");
    expect(fetchServerCounts).toHaveBeenCalledExactlyOnceWith(project, "/settings");
    expect(screen.queryByLabelText("New server credential")).toBeNull();
    expect(updateServerCountCredential).not.toHaveBeenCalled();
  });

  it("shows a harmless notice when the mapping API is not installed yet", async () => {
    vi.mocked(loadScopeMappings).mockResolvedValue({ state: "unavailable" });
    await show();
    expect(screen.getByText("App and Environment mappings aren’t available on this installation yet.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save mappings" })).toBeNull();
    expect(screen.getByRole("button", { name: "Save server settings" })).toBeTruthy();
  });

  it("paginates 111 rows and filters on ID, label and category; edit is staged, ID immutable", async () => {
    await show();
    const ui = getServer();
    expect(ui.getByText("1–15 of 111")).toBeTruthy();
    fireEvent.click(ui.getByRole("button", { name: "Next" }));
    expect(ui.getByText("16–30 of 111")).toBeTruthy();
    fireEvent.change(ui.getByLabelText("Search route ID or label"), { target: { value: "document_110" } });
    expect(ui.getByText("1–1 of 1")).toBeTruthy();
    fireEvent.change(ui.getByLabelText("Filter by category"), { target: { value: "Tools" } });
    expect(ui.getByText("No routes match these filters.")).toBeTruthy();
    fireEvent.change(ui.getByLabelText("Filter by category"), { target: { value: "Guides" } });
    fireEvent.click(ui.getByRole("button", { name: "Edit document_110" }));
    const dialog = within(screen.getByRole("dialog"));
    expect((dialog.getByLabelText("Route ID") as HTMLInputElement).readOnly).toBe(true);
    fireEvent.change(dialog.getByLabelText("Display label"), { target: { value: "Updated document" } });
    fireEvent.click(dialog.getByRole("button", { name: "Apply edit" }));
    expect(ui.getByText("Updated document")).toBeTruthy();
    fireEvent.change(ui.getByLabelText("Search route ID or label"), { target: { value: "updated document" } });
    expect(ui.getByText("1–1 of 1")).toBeTruthy();
    expect(saveServerCountSettings).not.toHaveBeenCalled();
  });

  it("rejects mixed invalid and duplicate pastes, previews append, and only saves explicitly without losing 111 existing rows", async () => {
    await show();
    const ui = getServer();
    fireEvent.click(ui.getByRole("button", { name: "Bulk paste" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Route records"), { target: { value: "id,label,category\ndocument_001,Existing,Tools\nhttps://example.com,URL,Tools" } });
    fireEvent.click(dialog.getByRole("button", { name: "Preview routes" }));
    expect(dialog.getByRole("alert").textContent).toContain("duplicate route ID");
    expect(dialog.getByRole("alert").textContent).toContain("lowercase route ID");
    expect(dialog.queryByRole("button", { name: "Add 2 to draft" })).toBeNull();
    const additions = [{ id: "articles", label: "Articles", category: "Guides" }, { id: "reference", label: "Reference", category: "Tools" }];
    fireEvent.change(dialog.getByLabelText("Route records"), { target: { value: JSON.stringify(additions) } });
    fireEvent.click(dialog.getByRole("button", { name: "Preview routes" }));
    expect(dialog.getByText(/Existing routes will be kept/)).toBeTruthy();
    expect(ui.getByText("111 / 160")).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Add 2 to draft" }));
    expect(ui.getByText("113 / 160")).toBeTruthy();
    expect(saveServerCountSettings).not.toHaveBeenCalled();
    vi.mocked(saveServerCountSettings).mockResolvedValue({ ok: true, settings: { ...serverConfig, routes: [...routes, ...additions] } });
    fireEvent.click(ui.getByRole("button", { name: "Save server settings" }));
    await waitFor(() => expect(ui.getByText("Server collection settings saved.")).toBeTruthy());
    expect(saveServerCountSettings).toHaveBeenCalledExactlyOnceWith(project.id, { enabled: true, routes: [...routes, ...additions] }, { enabled: true, routes });
  });

  it("does not display owner controls for a viewer or fetch settings for a stale project link", async () => {
    vi.mocked(fetchAnalytics).mockResolvedValue(Response.json({ ...browserConfig, canManageSettings: false }));
    vi.mocked(fetchServerCounts).mockResolvedValue(new Response(null, { status: 403 }));
    await show();
    expect(screen.queryByRole("button", { name: "Save settings" })).toBeNull();
    expect(screen.queryByRole("button", { name: /credential/i })).toBeNull();
    expect(screen.getByText("Only a project owner can change collection settings.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "App and Environment mappings" })).toBeNull();
    expect(loadScopeMappings).not.toHaveBeenCalled();
    cleanup();
    vi.clearAllMocks();
    render(await Page({ searchParams: Promise.resolve({ project: project.organizationId }) }));
    expect(screen.getByText(/selected project changed/)).toBeTruthy();
    expect(fetchAnalytics).not.toHaveBeenCalled();
    expect(fetchServerCounts).not.toHaveBeenCalled();
  });

  it("does not display a credential that arrives after closing its settings", async () => {
    let finish: (value: { ok: true; token: string }) => void = () => {};
    vi.mocked(updateServerCountCredential).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await show();
    const ui = getServer();
    fireEvent.click(ui.getByRole("button", { name: "Rotate credential" }));
    fireEvent.click(ui.getByRole("button", { name: "Confirm rotation" }));
    const details = screen.getByText("Server collection settings", { selector: "summary" }).closest("details")!;
    details.open = false;
    fireEvent(details, new Event("toggle"));
    finish({ ok: true, token });
    await waitFor(() => expect(screen.getByText("Credential generated.")).toBeTruthy());
    expect(screen.queryByLabelText("New server credential")).toBeNull();
    expect(document.body.innerHTML.includes(token)).toBe(false);
  });
});
