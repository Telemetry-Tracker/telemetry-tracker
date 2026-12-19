import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dashboardApiFetch } from "@/lib/dashboard-api";
import { revalidatePath } from "next/cache";
import { activeAnalyticsProject } from "../../../web-analytics/server";
import { ScopeMappingsEditor } from "./Editor";
import { saveScopeMappings } from "./actions";
import { scopeMappingsSchema, type ScopeChoices, type ScopeMappings } from "./model";

vi.mock("@/lib/dashboard-api", () => ({ dashboardApiFetch: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../../web-analytics/server", () => ({ activeAnalyticsProject: vi.fn() }));

const project = { id: "00000000-0000-4000-8000-000000000001", name: "Synthetic fixture", organizationId: "00000000-0000-4000-8000-000000000002" };
const path = `/api/v1/projects/${project.id}/web-analytics/scope-settings`;
const choices = { browser: { "https://example.test": "https://example.test", "https://preview.example.test": "https://preview.example.test" }, server: { home: "Home", pricing: "Pricing" } };
const none = { browser: [], server: [] };
const home = { routeId: "home", app: "Website", environment: "production" };
const existing = { browser: [], server: [home] };
const newOrigin = { origin: "https://example.test", app: "Tačko Tools", environment: "Production" };
const suggestions = { apps: ["Tačko Tools"], environments: ["Production"] };

function show(mappings: ScopeMappings, sources: ScopeChoices = choices) {
  return render(<ScopeMappingsEditor projectId={project.id} mappings={mappings} choices={sources} suggestions={suggestions} />);
}

beforeEach(() => { vi.mocked(activeAnalyticsProject).mockResolvedValue(project); });
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("App and Environment mapping settings", () => {
  it("only offers approved origins, edits local draft, and submits explicitly without replacing the other source", async () => {
    show(existing);
    expect(screen.getByText(/eligible new counts after saving/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add mapping" }));
    const editor = within(screen.getByRole("form", { name: "Add source mapping" }));
    const source = editor.getByLabelText("Approved source");
    expect(document.activeElement).toBe(source);
    expect(editor.getAllByRole("option").map((option) => (option as HTMLOptionElement).value)).toEqual(["", ...Object.keys(choices.browser)]);
    fireEvent.change(source, { target: { value: newOrigin.origin } });
    fireEvent.change(editor.getByLabelText("App"), { target: { value: newOrigin.app } });
    fireEvent.change(editor.getByLabelText("Environment"), { target: { value: "invalid/url" } });
    fireEvent.click(editor.getByRole("button", { name: "Stage mapping" }));
    expect(editor.getByRole("alert").textContent).toContain("Environment");
    fireEvent.change(editor.getByLabelText("Environment"), { target: { value: newOrigin.environment } });
    fireEvent.click(editor.getByRole("button", { name: "Stage mapping" }));
    expect(screen.getByText(newOrigin.app)).toBeTruthy();
    expect(dashboardApiFetch).not.toHaveBeenCalled();
    const next = { ...existing, browser: [newOrigin] };
    vi.mocked(dashboardApiFetch).mockResolvedValueOnce(Response.json(existing)).mockResolvedValueOnce(Response.json(next));
    fireEvent.click(screen.getByRole("button", { name: "Save mappings" }));
    await waitFor(() => expect(screen.getByText("App and Environment mappings saved.")).toBeTruthy());
    expect(dashboardApiFetch).toHaveBeenNthCalledWith(2, path,
      { method: "PUT", headers: { "Content-Type": "application/json" }, body: expect.any(String) },
      { projectIdOverride: project.id, organizationIdOverride: project.organizationId });
    expect(JSON.parse(vi.mocked(dashboardApiFetch).mock.calls[1][1]?.body as string)).toEqual(next);
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard/settings/web-analytics");
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard/web-analytics/server");
  });

  it("requires explicit removal of stale configured sources and never silently clears them", () => {
    show(existing, { ...choices, server: { pricing: "Pricing" } });
    fireEvent.change(screen.getByLabelText("Mapping source"), { target: { value: "server" } });
    expect(screen.getByText("No longer approved")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Save mappings" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Remove mapping for home" }));
    expect(screen.getByText("Removal staged. Historical counts are unchanged.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Save mappings" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Discard draft" }));
    expect(screen.getByText("No longer approved")).toBeTruthy();
    expect(dashboardApiFetch).not.toHaveBeenCalled();
  });

  it("paginates mapping sets without growing the page or changing the stored scope", () => {
    const rows = Array.from({ length: 111 }, (_, i) => ({ routeId: `page_${i}`, app: "Website", environment: "production" }));
    show({ browser: [], server: rows }, { ...choices, server: Object.fromEntries(rows.map(({ routeId }) => [routeId, routeId])) });
    fireEvent.change(screen.getByLabelText("Mapping source"), { target: { value: "server" } });
    expect(screen.getByText("1–10 of 111 mappings")).toBeTruthy();
    expect(screen.queryByText("page_110")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("11–20 of 111 mappings")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search mappings"), { target: { value: "page_110" } });
    expect(screen.getByText("page_110")).toBeTruthy();
    expect(dashboardApiFetch).not.toHaveBeenCalled();
  });

  it("stages all 101 approved unmapped server routes in one operation without touching other mappings", async () => {
    const initial = { browser: [newOrigin], server: [home] };
    const approvedIds = Array.from({ length: 101 }, (_, i) => `guide_${i + 1}`);
    show(initial, { ...choices, server: { home: "Home", ...Object.fromEntries(approvedIds.map((id) => [id, id])) } });
    fireEvent.change(screen.getByLabelText("Mapping source"), { target: { value: "server" } });
    fireEvent.change(screen.getByLabelText("Search mappings"), { target: { value: "no match" } });
    const button = screen.getByRole("button", { name: "Map all approved unmapped sources" });
    fireEvent.click(button);
    let form = within(screen.getByRole("form", { name: "Map all approved unmapped sources" }));
    expect(document.activeElement).toBe(form.getByLabelText("App"));
    expect(form.getByText("101")).toBeTruthy();
    fireEvent.click(form.getByRole("button", { name: "Cancel" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Map all approved unmapped sources" }));
    fireEvent.click(screen.getByRole("button", { name: "Map all approved unmapped sources" }));
    form = within(screen.getByRole("form", { name: "Map all approved unmapped sources" }));
    fireEvent.change(form.getByLabelText("App"), { target: { value: "Tačko Tools" } });
    fireEvent.change(form.getByLabelText("Environment"), { target: { value: "production" } });
    fireEvent.click(form.getByRole("button", { name: "Stage 101 mappings" }));
    const save = screen.getByRole("button", { name: "Save mappings" });
    expect(document.activeElement).toBe(save);
    expect(screen.getByText("101 mappings staged. Save mappings to apply them.")).toBeTruthy();
    expect(dashboardApiFetch).not.toHaveBeenCalled();
    const result = { browser: [newOrigin], server: [home, ...approvedIds.map((routeId) => ({ routeId, app: "Tačko Tools", environment: "production" }))] };
    vi.mocked(dashboardApiFetch).mockResolvedValueOnce(Response.json(initial)).mockResolvedValueOnce(Response.json(result));
    fireEvent.click(save);
    await waitFor(() => expect(screen.getByText("App and Environment mappings saved.")).toBeTruthy());
    expect(vi.mocked(dashboardApiFetch).mock.calls.filter(([, options]) => options?.method === "PUT")).toHaveLength(1);
    expect(JSON.parse(vi.mocked(dashboardApiFetch).mock.calls[1][1]?.body as string)).toEqual(result);
  });

  it("bulk-stages Browser origins only when Browser is selected", async () => {
    const initial = { browser: [newOrigin], server: [home] };
    show(initial);
    fireEvent.click(screen.getByRole("button", { name: "Map all approved unmapped sources" }));
    const form = within(screen.getByRole("form", { name: "Map all approved unmapped sources" }));
    expect(form.getByText(/approved unmapped source in Browser origins/)).toBeTruthy();
    fireEvent.change(form.getByLabelText("App"), { target: { value: "Website" } });
    fireEvent.change(form.getByLabelText("Environment"), { target: { value: "preview" } });
    fireEvent.click(form.getByRole("button", { name: "Stage 1 mapping" }));
    const result = { ...initial, browser: [...initial.browser, { origin: "https://preview.example.test", app: "Website", environment: "preview" }] };
    vi.mocked(dashboardApiFetch).mockResolvedValueOnce(Response.json(initial)).mockResolvedValueOnce(Response.json(result));
    fireEvent.click(screen.getByRole("button", { name: "Save mappings" }));
    await waitFor(() => expect(screen.getByText("App and Environment mappings saved.")).toBeTruthy());
    expect(JSON.parse(vi.mocked(dashboardApiFetch).mock.calls[1][1]?.body as string)).toEqual(result);
  });

  it("does not restore staged removals or write a stale bulk draft", async () => {
    show(existing);
    fireEvent.change(screen.getByLabelText("Mapping source"), { target: { value: "server" } });
    fireEvent.click(screen.getByRole("button", { name: "Remove mapping for home" }));
    fireEvent.click(screen.getByRole("button", { name: "Map all approved unmapped sources" }));
    const form = within(screen.getByRole("form", { name: "Map all approved unmapped sources" }));
    expect(form.getByText("1", { exact: true })).toBeTruthy();
    fireEvent.change(form.getByLabelText("App"), { target: { value: "Tools" } });
    fireEvent.change(form.getByLabelText("Environment"), { target: { value: "production" } });
    fireEvent.click(form.getByRole("button", { name: "Stage 1 mapping" }));
    expect(screen.queryByText("home", { exact: true })).toBeNull();
    expect(screen.getByText("pricing", { exact: true })).toBeTruthy();
    expect(dashboardApiFetch).not.toHaveBeenCalled();
    vi.mocked(dashboardApiFetch).mockResolvedValueOnce(Response.json({ ...existing, browser: [newOrigin] }));
    fireEvent.click(screen.getByRole("button", { name: "Save mappings" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("changed in another editor"));
    expect(vi.mocked(dashboardApiFetch).mock.calls.filter(([, options]) => options?.method === "PUT")).toHaveLength(0);
    expect(screen.getByText("pricing", { exact: true })).toBeTruthy();
  });

  it("blocks writes for wrong projects, invalid/duplicate inputs, denied owners, and changed snapshots", async () => {
    expect(scopeMappingsSchema.safeParse({ ...existing, server: [home, { ...home, app: "Another" }] }).success).toBe(false);
    expect(scopeMappingsSchema.safeParse({ ...none, browser: [{ ...newOrigin, origin: "https://example.test/private" }] }).success).toBe(false);
    expect(await saveScopeMappings(project.organizationId, none, none)).toMatchObject({ ok: false });
    expect(dashboardApiFetch).not.toHaveBeenCalled();
    vi.mocked(dashboardApiFetch).mockResolvedValueOnce(new Response(null, { status: 403 }));
    expect(await saveScopeMappings(project.id, none, none)).toMatchObject({ ok: false, message: expect.stringContaining("organization owner") });
    vi.mocked(dashboardApiFetch).mockResolvedValueOnce(Response.json(existing));
    expect(await saveScopeMappings(project.id, none, none)).toMatchObject({ ok: false, message: expect.stringContaining("changed in another editor") });
    expect(vi.mocked(dashboardApiFetch).mock.calls.every(([, options]) => options === undefined)).toBe(true);
  });
});
