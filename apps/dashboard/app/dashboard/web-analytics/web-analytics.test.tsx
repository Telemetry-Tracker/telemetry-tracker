import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DASHBOARD_NAV } from "@/app/components/dashboard/shell/dashboard-nav";
import Page from "./page";
import { loadWebAnalytics } from "./server";
import { loadServerCounts } from "./server/load";
import { OverviewWebAnalytics } from "./OverviewWebAnalytics";
import { saveWebAnalyticsSettings } from "./actions";
import { WebAnalyticsSettingsEditor } from "./WebAnalyticsSettingsEditor";
import { completeAnalyticsDays, parseWebAnalyticsRange, webAnalyticsWindow, type WebAnalyticsReport, type WebAnalyticsSettings } from "./model";
import { analyticsSettingsValidator } from "./settings-validation";

vi.mock("./daily-unique/load", () => ({ loadDailyUniqueSettings: vi.fn(async () => ({ state: "forbidden" })) }));
vi.mock("./server", () => ({ loadWebAnalytics: vi.fn() }));
vi.mock("./server/load", () => ({ loadServerCounts: vi.fn() }));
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
  vi.mocked(loadServerCounts).mockResolvedValue(value.state === "forbidden" ? { state: "forbidden", project } : { state: "failure" });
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

  it("shows pageviews, ordered allowlisted routes, daily values and a settings link", async () => {
    await show({ state: "ready", project, settings: config, report }, "7");
    expect(loadWebAnalytics).toHaveBeenLastCalledWith(7, { from: expect.any(String), to: expect.any(String) });
    expect(screen.getByText("127")).toBeTruthy();
    expect(screen.getByRole("link", { name: "7 days" }).getAttribute("aria-current")).toBe("page");
    expect(within(screen.getByRole("region", { name: "Top routes" })).getAllByRole("listitem").map((item) => item.textContent?.split(/\d/)[0])).toEqual(["HomepageWebsite", "LearnGuides"]);
    expect(screen.getByText("Daily values")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Collection settings" }).getAttribute("href")).toBe(`/dashboard/settings/web-analytics?project=${project.id}#browser-collection`);
    expect(screen.queryByRole("button", { name: "Save settings" })).toBeNull();
    expect(screen.queryByText("Not visited")).toBeNull();
    expect(screen.queryByText("Unique visitors")).toBeNull();
  });

  it("shows member guidance without showing owner controls on a disabled project", async () => {
    await show({ state: "disabled", project, settings: { ...config, enabled: false, canManageSettings: false } });
    expect(screen.getByText("Browser collection is off")).toBeTruthy();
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
    expect(screen.getByRole("alert").textContent).toContain("Unable to load consented browser pageviews");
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
    render(<WebAnalyticsSettingsEditor projectId={project.id} settings={{ ...config, enabled: false }} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /Enable collection/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(screen.getByText("Settings saved.")).toBeTruthy());
    expect(saveWebAnalyticsSettings).toHaveBeenCalledWith(project.id, {
      enabled: true, allowedOrigins: config.allowedOrigins, routes: config.routes,
    }, { enabled: false, allowedOrigins: config.allowedOrigins, routes: config.routes });
  });
});

it("keeps the two source totals, charts and route tables independent", async () => {
  vi.mocked(loadWebAnalytics).mockResolvedValue({ state: "ready", project, settings: config, report });
  vi.mocked(loadServerCounts).mockResolvedValue({ state: "ready", project,
    settings: { available: true, enabled: true, routes: [], tokenConfigured: true, canManageSettings: false },
    report: { from: report.from, to: report.to, retentionDays: 90, totals: { documentRequests: 503 },
      daily: [{ day: report.from, documentRequests: 503 }],
      routes: [{ id: "server_home", label: "Only server", category: "Website", documentRequests: 503 }] },
  });
  render(await Page({ searchParams: Promise.resolve({ days: "7" }) }));
  expect(screen.getByRole("link", { name: /Consented browser pageviews 127/i }).getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("link", { name: /Server document requests 503/i }).getAttribute("href")).toBe("/dashboard/web-analytics/server?days=7");
  expect(within(screen.getByRole("region", { name: "Top routes" })).queryByText("Only server")).toBeNull();
  expect(screen.queryByText("630")).toBeNull();
  expect(screen.getByText("How these measurements work").closest("details")?.open).toBe(false);
});

it("uses complete UTC days for the same project in Overview without inventing hourly counts", async () => {
  const now = new Date();
  const day = (offset: number) => new Date(now.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
  expect(completeAnalyticsDays(`${day(-8)}T11:00:00Z`, `${day(-1)}T23:59:59.999Z`, now)).toEqual({from:day(-7),to:day(-1)});
  expect(completeAnalyticsDays(`${day(-1)}T10:00:00Z`, `${day(-1)}T11:00:00Z`, now)).toBeNull();
  vi.mocked(loadWebAnalytics).mockResolvedValue({ state: "ready", project, settings: config, report });
  vi.mocked(loadServerCounts).mockResolvedValue({ state: "failure" });
  render(await OverviewWebAnalytics({ projectId: project.id, since: `${day(-8)}T11:00:00Z`, until: `${day(-1)}T23:59:59.999Z` }));
  expect(loadWebAnalytics).toHaveBeenCalledWith(30, {from:day(-7),to:day(-1)}, project.id);
  expect(loadServerCounts).toHaveBeenCalledWith(30, {from:day(-7),to:day(-1)}, project.id);
  expect(screen.getByRole("link", { name:"Open Web Analytics" }).getAttribute("href")).toContain(`from=${day(-7)}&to=${day(-1)}`);
  expect(screen.getByText("127")).toBeTruthy();
  expect(screen.getByText("Unavailable")).toBeTruthy();
});

it("shows today's independent UTC totals instead of falsely labeling default 24h or an hourly range", async () => {
  const now = new Date("2026-12-19T14:30:00Z");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  try {
    const day = "2026-12-19";
    vi.mocked(loadWebAnalytics).mockResolvedValue({ state: "ready", project, settings: config, report: { ...report, from: day, to: day } });
    vi.mocked(loadServerCounts).mockResolvedValue({ state: "ready", project,
      settings: { available: true, enabled: true, routes: [], tokenConfigured: true, canManageSettings: false },
      report: { from: day, to: day, retentionDays: 90, totals: { documentRequests: 503 }, daily: [{ day, documentRequests: 503 }], routes: [] },
    });
    for (const since of ["2026-12-18T14:30:00Z", "2026-12-19T13:30:00Z"]) {
      render(await OverviewWebAnalytics({ projectId: project.id, since, until: now.toISOString() }));
      expect(screen.getByText(/Today \(UTC, so far\).*Shown instead of the selected time range/)).toBeTruthy();
      expect(screen.getByText("127")).toBeTruthy();
      expect(screen.getByText("503")).toBeTruthy();
      expect(screen.queryByText("630")).toBeNull();
      expect(loadWebAnalytics).toHaveBeenLastCalledWith(30, { from: day, to: day }, project.id);
      expect(loadServerCounts).toHaveBeenLastCalledWith(30, { from: day, to: day }, project.id);
      expect(screen.getByRole("link", { name: "Open Web Analytics" }).getAttribute("href")).toBe(`/dashboard/web-analytics?from=${day}&to=${day}`);
      cleanup();
    }
  } finally { vi.useRealTimers(); }
});
