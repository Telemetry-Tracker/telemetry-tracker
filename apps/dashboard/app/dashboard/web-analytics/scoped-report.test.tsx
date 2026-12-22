import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { dashboardApiFetch } from "@/lib/dashboard-api";
import { GET as scopeOptions } from "@/app/api/web-analytics/scope-options/route";
import { activeAnalyticsProject, loadWebAnalytics } from "./server";
import { loadServerCounts } from "./server/load";
import Page from "./page";
import { loadScopedAnalytics } from "./scoped-report-server";


vi.mock("@/lib/dashboard-api", () => ({ dashboardApiFetch: vi.fn() }));
vi.mock("./server", () => ({ activeAnalyticsProject: vi.fn(), loadWebAnalytics: vi.fn() }));
vi.mock("./server/load", () => ({ loadServerCounts: vi.fn() }));
const scopedInput = { app:"Reader App", environment:"prod" };
const scope = { ...scopedInput, configured:true, observed:true };
const route = { id:"home", label:"Home", category:"Website" };
function dailyFixture(server: boolean, date: string) {
  const common = { from: date, to: date, retentionDays:90, scope };
  return server ? { ...common, totals:{documentRequests:25}, daily:[{day:date,documentRequests:25}], routes:[{...route,documentRequests:25}] }
    : { ...common,totalPageviews:7,days:[{date,pageviews:7}],routes:[{...route,pageviews:7}] };
}
function hourlyFixture() {
  const start = Date.UTC(2026,11,18,19);
  const hour = (i: number)=> new Date(start + i * 3600000).toISOString().replace(".000Z","Z");
  return { enabled:true, from:hour(0),toExclusive:hour(24),availableFrom:hour(22),observedHours:1,
    points:Array.from({length:24},(_,i)=>({hour:hour(i),count:i === 21 ? 8 : null, ...(i===21 ? {partial:true} : {})})),
    total:8, scope,
  };
}

const project = { id:"00000000-0000-4000-8000-000000000001", organizationId:"00000000-0000-4000-8000-000000000002", name:"Synthetic website" };
const today = () => new Date().toISOString().slice(0,10);
const window = () => ({ from:today(), to:today() });

afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("binds browser and server scoped daily requests to the same project and preserves range/source selectors", async () => {
  vi.mocked(activeAnalyticsProject).mockResolvedValue(project);
  vi.mocked(dashboardApiFetch).mockImplementation(async path => Response.json(dailyFixture(path.includes("/server-request-counts"), today())));
  render(await Page({searchParams:Promise.resolve({...window(),...scopedInput})}));
  expect(dashboardApiFetch).toHaveBeenCalledTimes(2);
  for (const [url, , scoped] of vi.mocked(dashboardApiFetch).mock.calls) {
    expect(url).toContain(`/projects/${project.id}/`);
    expect(url).toContain("app=Reader+App&environment=prod");
    expect(scoped).toEqual({projectIdOverride:project.id,organizationIdOverride:project.organizationId});
  }
  expect(loadWebAnalytics).not.toHaveBeenCalled();
  expect(loadServerCounts).not.toHaveBeenCalled();
  expect(screen.getByText("App:", {exact:false}).textContent).toContain("Reader App");
  expect(screen.getByRole("link",{name:/Consented browser pageviews 7/})).toBeTruthy();
  expect(screen.getByRole("link",{name:/Server document requests 25/}).getAttribute("href")).toContain("app=Reader+App&environment=prod");
  expect(screen.getByRole("link",{name:"Last 24 hours"}).getAttribute("href")).toContain("period=24h&source=browser&app=Reader+App&environment=prod");
  expect(screen.getByRole("link",{name:"7 days"}).getAttribute("href")).toContain("days=7&source=browser&app=Reader+App&environment=prod");
  const clear = screen.getByRole("link",{name:"Clear App and Env filters"}).getAttribute("href");
  expect(clear).toContain(`from=${today()}&to=${today()}`);
  expect(clear).not.toContain("app=");
  expect(within(screen.getByRole("region",{name:"Top tagged routes"})).getByText("Home")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /UTC · 7 pageviews/ }), { detail: 1 });
  expect(within(screen.getByRole("status")).getByText("7 pageviews")).toBeTruthy();
});

it("does not display unscoped data for filtered requests, even if an old API responds 200", async () => {
  vi.mocked(activeAnalyticsProject).mockResolvedValue(project);
  vi.mocked(dashboardApiFetch).mockImplementation(async path => {
    const {scope: _ignored, ...legacy}=dailyFixture(path.includes("/server-request-counts"),today());
    return Response.json(legacy);
  });
  render(await Page({searchParams:Promise.resolve({...window(),...scopedInput})}));
  expect(screen.getByText("Filtered Web Analytics unavailable")).toBeTruthy();
  expect(screen.queryByText("25")).toBeNull();
  expect(loadWebAnalytics).not.toHaveBeenCalled();
  expect(loadServerCounts).not.toHaveBeenCalled();
});

it("distinguishes no tagged data from zero and leaves workspace-wide mode unfiltered", async () => {
  vi.mocked(activeAnalyticsProject).mockResolvedValue(project);
  vi.mocked(dashboardApiFetch).mockImplementation(async path => {
    const day = today();
    const res = dailyFixture(path.includes("/server-request-counts"), day);
    if ("totals" in res) return Response.json({ ...res, totals:{documentRequests:null}, routes:[], daily:[{day,documentRequests:null}], scope:{...res.scope,observed:false} });
    return Response.json(res);
  });
  render(await Page({searchParams:Promise.resolve({...window(),...scopedInput})}));
  expect(screen.getByRole("link",{name:/Server document requests — No tagged data/})).toBeTruthy();
  expect(screen.queryByRole("link",{name:/Server document requests 0/})).toBeNull();
  cleanup(); vi.clearAllMocks();
  render(await Page({searchParams:Promise.resolve({projectScope:"all",...scopedInput})}));
  expect(screen.getByRole("alert").textContent).toContain("require a single project");
  expect(dashboardApiFetch).not.toHaveBeenCalled();
  cleanup();
  render(await Page({searchParams:Promise.resolve({app:["Alpha","Beta"]})}));
  expect(screen.getByRole("alert").textContent).toContain("invalid");
  expect(dashboardApiFetch).not.toHaveBeenCalled();
});

it("passes explicit hourly scope and validates its response metadata", async () => {
  vi.mocked(activeAnalyticsProject).mockResolvedValue(project);
  vi.mocked(dashboardApiFetch).mockImplementation(async () => Response.json(hourlyFixture()));
  const result = await loadScopedAnalytics(scopedInput,"hourly");
  expect(result?.browser).toMatchObject({state:"ready",total:8,hourly:{observedHours:1}});
  expect(vi.mocked(dashboardApiFetch).mock.calls.every(([url]) => url.endsWith("/hourly?app=Reader+App&environment=prod"))).toBe(true);
});

it("scope options proxy refuses a stale or cross-project identifier before calling the API", async () => {
  vi.mocked(activeAnalyticsProject).mockResolvedValue(project);
  const mismatch = await scopeOptions(new Request("https://dashboard.test/api/web-analytics/scope-options?project=other"));
  expect(mismatch.status).toBe(404);
  expect(dashboardApiFetch).not.toHaveBeenCalled();
  vi.mocked(dashboardApiFetch).mockResolvedValue(Response.json({ browser:[scopedInput],server:[] }));
  const ok = await scopeOptions(new Request(`https://dashboard.test/api/web-analytics/scope-options?project=${project.id}`));
  expect(ok.headers.get("cache-control")).toContain("no-store");
  expect(await ok.json()).toEqual({projectId:project.id,browser:[scopedInput],server:[]});
});

it("keeps historical options discoverable beyond the current per-source configuration limits", async () => {
  vi.mocked(activeAnalyticsProject).mockResolvedValue(project);
  const former = (n: number) => Array.from({length:n}, (_, i) => ({app:`Former app ${i+1}`,environment:"prod"}));
  vi.mocked(dashboardApiFetch).mockResolvedValue(Response.json({browser:former(17),server:former(161)}));
  const result = await scopeOptions(new Request(`https://dashboard.test/api/web-analytics/scope-options?project=${project.id}`));
  expect(result.status).toBe(200);
  expect((await result.json()).server).toHaveLength(161);
});
