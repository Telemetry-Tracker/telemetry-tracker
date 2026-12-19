import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DASHBOARD_NAV } from "@/app/components/dashboard/shell/dashboard-nav";
import Page from "./page";
import { loadWebAnalytics } from "./server";
import { saveWebAnalyticsSettings } from "./actions";
import { parseWebAnalyticsRange, webAnalyticsWindow, type WebAnalyticsReport, type WebAnalyticsSettings } from "./model";
import { analyticsSettingsValidator } from "./settings-validation";

vi.mock("./server", () => ({ loadWebAnalytics: vi.fn() }));
vi.mock("./actions", () => ({ saveWebAnalyticsSettings: vi.fn() }));

const project = { id: "00000000-0000-4000-8000-000000000001", name: "Synthetic fixture", organizationId: "00000000-0000-4000-8000-000000000002" };
const config: WebAnalyticsSettings = {
  retentionDays: 90, enabled: true, canManageSettings: true, allowedOrigins: ["https://example.com"],
  routes: [{ id: "home", label: "Homepage", category: "Website" }],
};
const report: WebAnalyticsReport = {
  retentionDays: 90, from: "2026-07-01", to: "2026-07-07", totalPageviews: 127,
  days: [{ date: "2026-07-01", pageviews: 121 }, { date: "2026-07-02", pageviews: 6 }],
  routes: [
    { id: "learn", label: "Learn", category: "Guides", pageviews: 6 },
    { id: "home", label: "Homepage", category: "Website", pageviews: 121 },
    { id: "zero", label: "Not visited", category: "Website", pageviews: 0 },
  ],
};

async function show(value: Awaited<ReturnType<typeof loadWebAnalytics>>, days?: string) {
  vi.mocked(loadWebAnalytics).mockResolvedValue(value);
  return render(await Page({ searchParams: Promise.resolve({ days }) }));
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("Web Analytics report", () => {
  it("uses the project nav and inclusive UTC ranges", () => {
    expect(DASHBOARD_NAV.find((item) => item.href === "/dashboard/web-analytics")?.enabled).toBe(true);
    expect(["7", "30", "90", "91"].map(parseWebAnalyticsRange)).toEqual([7, 30, 90, 30]);
    expect(webAnalyticsWindow(7, new Date("2026-03-01T22:00:00-03:00"))).toEqual({ from: "2026-02-24", to: "2026-03-02" });
  });

  it("shows pageviews, ordered allowlisted routes, daily values and owner controls", async () => {
    await show({ state: "ready", project, settings: config, report }, "7");
    expect(loadWebAnalytics).toHaveBeenLastCalledWith(7);
    expect(screen.getByText("127")).toBeTruthy();
    expect(screen.getByRole("link", { name: "7 days" }).getAttribute("aria-current")).toBe("page");
    expect(within(screen.getByRole("region", { name: "Top routes" })).getAllByRole("listitem").map((item) => item.textContent?.split(/\d/)[0])).toEqual(["HomepageWebsite", "LearnGuides"]);
    expect(screen.getByText("Daily values")).toBeTruthy();
    expect(screen.getByText("Collection settings")).toBeTruthy();
    expect(screen.queryByText("Not visited")).toBeNull();
    expect(screen.queryByText("Unique visitors")).toBeNull();
  });

  it("shows member guidance without showing owner controls on a disabled project", async () => {
    await show({ state: "disabled", project, settings: { ...config, enabled: false, canManageSettings: false } });
    expect(screen.getByText("Collection is off")).toBeTruthy();
    expect(screen.getByText(/Ask a project owner/)).toBeTruthy();
    expect(screen.queryByText("Collection settings")).toBeNull();
  });

  it("distinguishes empty measurements, ACL denial and API error", async () => {
    await show({ state: "ready", project, settings: config, report: { ...report, totalPageviews: 0, routes: [] } });
    expect(screen.getByText("No measured pageviews")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    cleanup();
    await show({ state: "forbidden", project });
    expect(screen.getByText("Project-wide access required")).toBeTruthy();
    cleanup();
    await show({ state: "reportFailure", project, settings: config });
    expect(screen.getByRole("alert").textContent).toContain("Unable to load Web Analytics");
    expect(screen.queryByText("No measured pageviews")).toBeNull();
  });

  it("validates exact origins and refuses invalid or duplicate allowlist values", () => {
    expect(analyticsSettingsValidator.safeParse({
      enabled: true, allowedOrigins: ["http://localhost:3000", "https://example.com"], routes: config.routes,
    }).success).toBe(true);
    for (const bad of ["https://example.com/", "https://example.com/path", "http://example.com", "https://user@example.com", "https://example.com?tag=x"]) {
      expect(analyticsSettingsValidator.safeParse({ enabled: true, allowedOrigins: [bad], routes: config.routes }).success).toBe(false);
    }
    expect(analyticsSettingsValidator.safeParse({ enabled: true, allowedOrigins: config.allowedOrigins, routes: [...config.routes, ...config.routes] }).success).toBe(false);
    expect(analyticsSettingsValidator.safeParse({ enabled: true, allowedOrigins: [], routes: config.routes }).success).toBe(false);
  });

  it("submits only editable settings with the active project, and announces the result", async () => {
    vi.mocked(saveWebAnalyticsSettings).mockResolvedValue({ ok: true, settings: config });
    await show({ state: "disabled", project, settings: { ...config, enabled: false } });
    fireEvent.click(screen.getByRole("checkbox", { name: /Enable collection/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Settings saved."));
    expect(saveWebAnalyticsSettings).toHaveBeenCalledWith(project.id, {
      enabled: true, allowedOrigins: config.allowedOrigins, routes: config.routes,
    });
  });
});
