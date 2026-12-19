import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Page from "./page";
import { loadServerCounts } from "./load";
import { loadWebAnalytics } from "../server";
import { saveServerCountSettings, updateServerCountCredential } from "./actions";
import { ServerCountSettingsEditor } from "./Settings";
import { reportSchema, settingsInputSchema, settingsSchema, type ServerCountSettings, type ServerCountReport } from "./model";

vi.mock("../daily-unique/load", () => ({ loadDailyUniqueSettings: vi.fn(async () => ({ state: "forbidden" })) }));
vi.mock("../server", () => ({ loadWebAnalytics: vi.fn() }));
vi.mock("./load", () => ({ loadServerCounts: vi.fn() }));
vi.mock("./actions", () => ({ saveServerCountSettings: vi.fn(), updateServerCountCredential: vi.fn() }));

const project = { id: "00000000-0000-4000-8000-000000000001", name: "Synthetic fixture", organizationId: "00000000-0000-4000-8000-000000000002" };
const config: ServerCountSettings = {
  available: true, enabled: true, tokenConfigured: true, canManageSettings: true,
  routes: [{ id: "home", label: "Homepage", category: "Website" }],
};
const report: ServerCountReport = {
  retentionDays: 90, from: "2026-07-01", to: "2026-07-07", totals: { documentRequests: 126 },
  daily: [{ day: "2026-07-01", documentRequests: 126 }],
  routes: [{ id: "home", label: "Homepage", category: "Website", documentRequests: 126 }],
};

async function show(value: Awaited<ReturnType<typeof loadServerCounts>>) {
  vi.mocked(loadServerCounts).mockResolvedValue(value);
  vi.mocked(loadWebAnalytics).mockResolvedValue({ state: "failure" });
  render(await Page({ searchParams: Promise.resolve({ days: "7" }) }));
}

afterEach(() => {
  cleanup(); vi.resetAllMocks();
});

it("renders an isolated server report with UTC dates and distinct source navigation", async () => {
  await show({ state: "ready", project, settings: config, report });
  expect(loadServerCounts).toHaveBeenLastCalledWith(7, { from: expect.any(String), to: expect.any(String) });
  expect(screen.getByRole("link", { name: /Server document requests/ }).getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("link", { name: /Consented browser pageviews/ }).getAttribute("href")).toBe("/dashboard/web-analytics?days=7&source=browser");
  expect(screen.getByRole("link", { name: "7 days" }).getAttribute("aria-current")).toBe("page");
  expect(within(screen.getByRole("region", { name: "Server document requests by day" })).getByText("Jul 1 to Jul 7")).toBeTruthy();
  expect(screen.getByText(/These are separate measurements, never added together/)).toBeTruthy();
  expect(screen.getAllByText("126")).toHaveLength(3);
  expect(screen.queryByText("Total pageviews")).toBeNull();
  expect(screen.getByRole("link", { name: "Collection settings" }).getAttribute("href")).toBe(`/dashboard/settings/web-analytics?project=${project.id}#server-collection`);
  expect(screen.queryByRole("button", { name: /credential/i })).toBeNull();
});

it("does not give a non-owner controls, and shows retained counts while paused", async () => {
  await show({ state: "ready", project, settings: { ...config, enabled: false, canManageSettings: false }, report });
  expect(screen.getByText("Retained counts · collection is off")).toBeTruthy();
  expect(screen.getByRole("region", { name: "Server document requests by day" })).toBeTruthy();
  expect(screen.queryByText("Server collection settings")).toBeNull();
  expect(screen.queryByRole("button", { name: /credential/i })).toBeNull();
});

it("keeps unavailable measurements distinct from zero", async () => {
  await show({ state: "reportFailure", project, settings: config });
  expect(screen.getByRole("alert").textContent).toContain("Unable to load server document requests");
  expect(screen.queryByText("No server document requests measured in this range.")).toBeNull();
});

it("confirms rotation and revocation, then removes the one-time token when dismissed", async () => {
  const token = `TTDOC1.${project.id}.${"x".repeat(43)}`;
  vi.mocked(updateServerCountCredential).mockResolvedValueOnce({ ok: true, token }).mockResolvedValueOnce({ ok: true });
  render(<ServerCountSettingsEditor projectId={project.id} settings={config} />);
  fireEvent.click(screen.getByRole("button", { name: "Rotate credential" }));
  expect(updateServerCountCredential).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirm rotation" }));
  await waitFor(() => expect((screen.getByLabelText("New server credential") as HTMLInputElement).value).toBe(token));
  expect(updateServerCountCredential).toHaveBeenLastCalledWith(project.id, "rotate");
  fireEvent.click(screen.getByRole("button", { name: "Hide credential" }));
  expect(screen.queryByLabelText("New server credential")).toBeNull();
  expect(document.body.innerHTML.includes(token)).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Revoke credential" }));
  expect(updateServerCountCredential).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Confirm revocation" }));
  await waitFor(() => expect(screen.getByText("Credential revoked.")).toBeTruthy());
  expect(updateServerCountCredential).toHaveBeenLastCalledWith(project.id, "revoke");
});

it("writes only the server enablement and fixed routes", async () => {
  const paused = { ...config, enabled: false };
  vi.mocked(saveServerCountSettings).mockResolvedValue({ ok: true, settings: config });
  render(<ServerCountSettingsEditor projectId={project.id} settings={paused} />);
  fireEvent.click(screen.getByRole("checkbox", { name: /Enable server document collection/ }));
  fireEvent.click(screen.getByRole("button", { name: "Save server settings" }));
  await waitFor(() => expect(screen.getByText("Server collection settings saved.")).toBeTruthy());
  expect(saveServerCountSettings).toHaveBeenCalledWith(project.id, { enabled: true, routes: config.routes }, { enabled: false, routes: config.routes });
});


it("separates the installation switch and permits revocation without enabling or rotating", async () => {
  await show({ state: "ready", project, settings: { ...config, available: false, enabled: false }, report });
  expect(screen.getByText("Retained counts · intake unavailable")).toBeTruthy();
  cleanup();
  render(<ServerCountSettingsEditor projectId={project.id} settings={{ ...config, available: false, enabled: false }} />);
  expect((screen.getByRole("checkbox", { name: /Enable server document collection/ }) as HTMLInputElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Rotate credential" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Revoke credential" }) as HTMLButtonElement).disabled).toBe(false);
});

it("supports 160 allowed route IDs and renders retained historical routes without truncation", async () => {
  const routes = Array.from({ length: 160 }, (_, i) => ({ id: `page_${i + 1}`, label: `Page ${i + 1}`, category: "Website" }));
  const settings = { ...config, routes };
  const fullReport = { ...report, totals: { documentRequests: 161 }, daily: [{ day: report.from, documentRequests: 161 }], routes: [
    ...routes.map(route => ({ ...route, documentRequests: 1 })),
    { id: "old_page", label: "Old page", category: "Other", documentRequests: 1 },
  ] };
  expect(settingsSchema.parse(settings).routes).toHaveLength(160);
  expect(settingsInputSchema.safeParse({ enabled: true, routes: [...routes, config.routes[0]] }).success).toBe(false);
  expect(reportSchema.parse(fullReport).routes).toHaveLength(161);
  await show({ state: "ready", project, settings, report: fullReport });
  const result = within(screen.getByRole("region", { name: "Top routes" }));
  expect(result.getAllByRole("listitem")).toHaveLength(161);
  expect(result.getByText("Page 160")).toBeTruthy();
  expect(result.getByText("Old page")).toBeTruthy();
  cleanup();
  render(<ServerCountSettingsEditor projectId={project.id} settings={settings} />);
  expect((screen.getByRole("button", { name: "Add route" }) as HTMLButtonElement).disabled).toBe(true);
});
