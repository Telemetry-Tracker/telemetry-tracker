import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { dashboardApiFetch } from "@/lib/dashboard-api";
import { getDashboardWorkspaceForRequest } from "@/lib/dashboard-workspace-request";
import { activeAnalyticsProject, loadWebAnalytics } from "./server";
import { loadServerCounts } from "./server/load";
import Page from "./page";
import ServerPage from "./server/page";
import { hourlyReportSchema } from "./hourly-model";
import { loadHourlyAnalytics } from "./hourly-server";

vi.mock("@/lib/dashboard-api", () => ({ dashboardApiFetch: vi.fn() }));
vi.mock("@/lib/dashboard-workspace-request", () => ({ getDashboardWorkspaceForRequest: vi.fn() }));
vi.mock("./server", () => ({ activeAnalyticsProject: vi.fn(), loadWebAnalytics: vi.fn() }));
vi.mock("./server/load", () => ({ loadServerCounts: vi.fn() }));

const project = { id:"00000000-0000-4000-8000-000000000001", organizationId:"00000000-0000-4000-8000-000000000002", name:"Synthetic website" };
const start = Date.UTC(2026, 11, 18, 19);
const hour = (i: number) => new Date(start + i * 3600000).toISOString().replace(".000Z", "Z");
function fixture(values: Record<number, number>, enabled = true) {
  const keys = Object.keys(values).map(Number);
  return {
    enabled, from: hour(0), toExclusive: hour(24),
    availableFrom: keys.length ? hour(Math.min(...keys)) : null, observedHours:keys.length,
    points: Array.from({ length:24 }, (_, i) => ({ hour:hour(i), count:values[i] ?? null })),
    total: keys.length ? Object.values(values).reduce((a,b)=>a+b,0) : null,
  };
}
function configure(browser = fixture({ 20:0, 21:7, 23:4 }), server = fixture({ 17:20, 23:2 })) {
  vi.mocked(activeAnalyticsProject).mockResolvedValue(project);
  vi.mocked(dashboardApiFetch).mockImplementation(async path => Response.json(path.includes("server-request-counts") ? server : browser));
}
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("validates the 24-hour contiguous UTC window, null gaps, zero and source total", () => {
  const report = fixture({ 20:0, 23:8 });
  expect(hourlyReportSchema.parse(report).points[20]!.count).toBe(0);
  expect(hourlyReportSchema.parse(report).points[21]!.count).toBeNull();
  expect(hourlyReportSchema.safeParse({...report,total:0}).success).toBe(false);
  expect(hourlyReportSchema.safeParse({...report,toExclusive:hour(23)}).success).toBe(false);
  expect(hourlyReportSchema.safeParse({...report,points:report.points.slice(1)}).success).toBe(false);
  expect(hourlyReportSchema.safeParse({...report,points:report.points.map(p=>({...p,hour:hour(3)}))}).success).toBe(false);
  expect(hourlyReportSchema.parse(fixture({},false)).total).toBeNull();
});

it("loads only the two scoped hourly endpoints and never mixes daily data", async () => {
  configure();
  expect((await loadHourlyAnalytics()).state).toBe("ready");
  for (const resource of ["web-analytics", "server-request-counts"]) {
    expect(dashboardApiFetch).toHaveBeenCalledWith(
      `/api/v1/projects/${project.id}/${resource}/hourly`, undefined,
      { projectIdOverride:project.id,organizationIdOverride:project.organizationId },
    );
  }
  expect(loadWebAnalytics).not.toHaveBeenCalled();
  expect(loadServerCounts).not.toHaveBeenCalled();
});

it("shows both totals but charts one source, visibly marks missing vs zero, and retains daily range options", async () => {
  configure();
  const view = render(await Page({searchParams:Promise.resolve({ period:"24h" })}));
  expect(screen.getByRole("link",{name:"Last 24 hours"}).getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("link",{name:"7 days"}).getAttribute("href")).toBe("/dashboard/web-analytics?days=7&source=browser");
  expect(screen.getByRole("link",{name:/Consented browser pageviews 11/}).getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("link",{name:/Server document requests 22/}).getAttribute("href")).toBe("/dashboard/web-analytics/server?period=24h");
  const section=screen.getByRole("region",{name:"Consented browser pageviews by hour"});
  expect(within(section).getByText(/Partial coverage: 3 of 24/)).toBeTruthy();
  expect(view.container.querySelectorAll('[data-hour-state="unknown"]')).toHaveLength(21);
  expect(view.container.querySelectorAll('[data-hour-state="zero"]')).toHaveLength(1);
  expect(view.container.querySelector('[data-hour-state="observed"]')?.getAttribute("style")).toContain("linear-gradient");
  expect(within(section).getAllByText("No hourly data")).toHaveLength(21);
  expect(within(section).getAllByText("0")).toHaveLength(2);
  expect(screen.queryByText("33")).toBeNull();
  cleanup();
  render(await ServerPage({searchParams:Promise.resolve({ period:"24h" })}));
  expect(screen.getByRole("region",{name:"Server document requests by hour"})).toBeTruthy();
});

it("keeps all-null history unavailable without falsely treating it as zero", async () => {
  configure(fixture({}), fixture({},false));
  render(await Page({searchParams:Promise.resolve({ period:"24h" })}));
  expect(screen.getByText("No hourly measurements are available in this window.")).toBeTruthy();
  expect(screen.getByText("Hourly collection unavailable for this project")).toBeTruthy();
  expect(screen.queryByRole("link",{name:/Consented browser pageviews 0/})).toBeNull();
});

it("does not fetch either hourly or daily data for All projects in hourly view", async () => {
  vi.mocked(getDashboardWorkspaceForRequest).mockResolvedValue({ projects:[],organizations:[{id:project.organizationId,name:"Team workspace"}], resolvedOrgId:project.organizationId,effectiveProjectId:project.id });
  render(await Page({searchParams:Promise.resolve({ period:"24h",projectScope:"all" })}));
  expect(screen.getByText(/Hourly Web Analytics is not available for All projects/)).toBeTruthy();
  expect(screen.getByRole("link",{name:"7 days"}).getAttribute("href")).toContain("projectScope=all");
  expect(dashboardApiFetch).not.toHaveBeenCalled();
  expect(activeAnalyticsProject).not.toHaveBeenCalled();
});

it("reports completed partial buckets without replacing null hours or mixing the two totals", async () => {
  const withPartial = (source: ReturnType<typeof fixture>, begin: number) => ({
    ...source, availableFrom: hour(begin),
    points: source.points.map((point, index) => ({ ...point, partial: point.count !== null && index < begin })),
  });
  const browser = withPartial(fixture({ 19:8, 22:7 }), 20);
  const server = withPartial(fixture({ 18:21, 19:6 }), 20);
  expect(hourlyReportSchema.parse(browser).points[19]).toEqual({ hour:hour(19), count:8, partial:true });
  expect(hourlyReportSchema.safeParse({ ...browser, availableFrom:null }).success).toBe(false);
  const noBaseline = { ...browser, availableFrom:null, points:browser.points.map(point => ({ ...point, partial:point.count !== null })) };
  expect(hourlyReportSchema.parse(noBaseline).observedHours).toBe(2);
  expect(hourlyReportSchema.safeParse({...browser,points:browser.points.map((point,index)=>index===20?{...point,partial:true}:point)}).success).toBe(false);
  expect(hourlyReportSchema.parse({...browser, points:browser.points.map(({ hour, count })=>({ hour, count }))}).total).toBe(15);
  configure(browser, server);
  const view = render(await Page({searchParams:Promise.resolve({ period:"24h" })}));
  const browserCard = screen.getByRole("link",{name:/Consented browser pageviews 15/});
  const serverCard = screen.getByRole("link",{name:/Server document requests 27/});
  expect(within(browserCard).getByText(/Includes a partially measured hour/)).toBeTruthy();
  expect(within(serverCard).getByText(/Includes 2 partially measured hours/)).toBeTruthy();
  expect(view.container.querySelector('[data-hour-state="partial"]')?.closest("button")?.getAttribute("aria-label")).toContain("8 pageviews");
  expect(view.container.querySelectorAll('[data-hour-state="unknown"]')).toHaveLength(22);
  expect(screen.getByText("(partial)")).toBeTruthy();
  expect(screen.getByText(/Striped blue bars are partially measured hours/)).toBeTruthy();
  expect(screen.queryByText("42")).toBeNull();
});
