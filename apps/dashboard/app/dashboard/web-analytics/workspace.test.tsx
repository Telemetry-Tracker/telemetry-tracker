import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { dashboardApiFetch } from "@/lib/dashboard-api";
import { getDashboardWorkspaceForRequest } from "@/lib/dashboard-workspace-request";
import { hasAllProjectsQuery, projectScopeHref } from "@/lib/dashboard-project-scope";
import { parseOverviewTimeRangeOrDefault } from "@/lib/time-range";
import Page from "./page";
import ServerPage from "./server/page";
import { loadWebAnalytics } from "./server";
import { loadServerCounts } from "./server/load";
import { loadWorkspaceWebAnalytics, workspaceChart, workspaceReportSchema } from "./workspace";
import { WorkspaceOverview } from "../overview/WorkspaceOverview";

vi.mock("@/lib/dashboard-api", () => ({ dashboardApiFetch: vi.fn() }));
vi.mock("@/lib/dashboard-workspace-request", () => ({ getDashboardWorkspaceForRequest: vi.fn() }));
vi.mock("./server", () => ({ loadWebAnalytics: vi.fn() }));
vi.mock("./server/load", () => ({ loadServerCounts: vi.fn() }));
vi.mock("../overview/WorkspaceProjectLinks", () => ({ WorkspaceProjectLinks: ({ projects }: {projects: {id:string;name:string}[]}) =>
  <ul>{projects.map(project => <li key={project.id}>{project.name}</li>)}</ul> }));
vi.mock("@/app/components/dashboard/TimeRangePicker", () => ({ TimeRangePicker: () => null }));

const id = "00000000-0000-4000-8000-000000000001";
const p1 = "00000000-0000-4000-8000-000000000002";
const p2 = "00000000-0000-4000-8000-000000000003";
const outsider = "00000000-0000-4000-8000-000000000004";
const today = () => new Date().toISOString().slice(0, 10);
const fromTo = () => ({ from: today(), to: today() });
const projectMeta = [{ id:p1, organizationId:id, name:"Project A", slug:"a" }, { id:p2, organizationId:id, name:"Project B", slug:"b" },
  { id:outsider, organizationId:outsider, name:"Cross-org project", slug:"outside" }];
const route = (projectId:string, projectName:string) => ({ projectId, projectName, id:"home", label:"Home", category:"Website" });
const fixture = () => ({
  ...fromTo(), retentionDays:90, projectCount:2,
  browser:{ enabledProjects:2,totalPageviews:47,days:[{date:today(),pageviews:47}],routes:[
    {...route(p1,"Project A"),pageviews:45}, {...route(p2,"Project B"),pageviews:2},
  ] },
  server:{ enabledProjects:1,totals:{documentRequests:301},daily:[{day:today(),documentRequests:301}],routes:[
    {...route(p2,"Project B"),documentRequests:301},
  ] },
});
function workspace() {
  vi.mocked(getDashboardWorkspaceForRequest).mockResolvedValue({ organizations:[{id,name:"Fixture Workspace"}], projects:projectMeta, resolvedOrgId:id, effectiveProjectId:p1 });
}
function report() {
  workspace();
  vi.mocked(dashboardApiFetch).mockImplementation(async () => Response.json(fixture()));
}

afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("preserves All projects across supported routes, never as a UUID or project-specific filter", () => {
  const params = new URLSearchParams("range=7d&days=30&app=api&environment=prod&platform=web&release=2&projectScope=all");
  expect(hasAllProjectsQuery("/dashboard/overview", params)).toBe(true);
  expect(hasAllProjectsQuery("/dashboard/events", params)).toBe(false);
  expect(hasAllProjectsQuery("/dashboard/overview", new URLSearchParams("projectScope=all&projectScope=all"))).toBe(false);
  expect(projectScopeHref("/dashboard/web-analytics/server", params, true)).toBe("/dashboard/web-analytics/server?range=7d&days=30&projectScope=all");
  expect(projectScopeHref("/dashboard/overview", params, false)).toBe("/dashboard/overview?range=7d&days=30");
});

it("requests only the session's active organization and omits the last concrete project header", async () => {
  report();
  expect((await loadWorkspaceWebAnalytics(fromTo())).state).toBe("ready");
  expect(dashboardApiFetch).toHaveBeenCalledWith(
    `/api/v1/organizations/${id}/web-analytics?from=${today()}&to=${today()}`, undefined,
    { organizationIdOverride:id, omitProjectHeader:true },
  );
  expect(workspaceChart(workspaceReportSchema.parse(fixture()),"browser").routes.map(r=>r.id)).toEqual([`${p1}:home`,`${p2}:home`]);
  vi.mocked(getDashboardWorkspaceForRequest).mockResolvedValue({ organizations:[], projects:projectMeta, resolvedOrgId:outsider, effectiveProjectId:p1 });
  vi.mocked(dashboardApiFetch).mockClear();
  expect((await loadWorkspaceWebAnalytics(fromTo())).state).toBe("noWorkspace");
  expect(dashboardApiFetch).not.toHaveBeenCalled();
});

it("shows the two metrics and separately named matching routes, with no project settings", async () => {
  report();
  render(await Page({searchParams:Promise.resolve({...fromTo(),projectScope:"all"})}));
  expect(screen.getByText("Fixture Workspace · All projects")).toBeTruthy();
  expect(screen.getByRole("link",{name:/Consented browser pageviews 47/})).toBeTruthy();
  const server = screen.getByRole("link",{name:/Server document requests 301/});
  expect(server.getAttribute("href")).toContain("projectScope=all");
  expect(screen.getByRole("link",{name:"7 days"}).getAttribute("href")).toContain("projectScope=all");
  const routes = within(screen.getByRole("region",{name:"Top routes"}));
  expect(routes.getAllByText("Home")).toHaveLength(2);
  expect(routes.getByText("Project A · Website")).toBeTruthy();
  expect(routes.getByText("Project B · Website")).toBeTruthy();
  expect(screen.queryByText("348")).toBeNull();
  const estimates = within(screen.getByRole("region", {name:"Estimated daily unique visitors"}));
  expect(estimates.getByText(/workspace estimates are not calculated/)).toBeTruthy();
  expect(estimates.queryByRole("table")).toBeNull();
  expect(estimates.queryByRole("button")).toBeNull();
  expect(vi.mocked(dashboardApiFetch).mock.calls.every(([url]) => !url.includes("daily-unique-visitors"))).toBe(true);
  expect(screen.queryByText(/^(Server )?Collection settings$/i)).toBeNull();
  expect(loadWebAnalytics).not.toHaveBeenCalled();
  expect(loadServerCounts).not.toHaveBeenCalled();
  cleanup();
  render(await ServerPage({searchParams:Promise.resolve({...fromTo(),projectScope:"all"})}));
  expect(screen.getByRole("link",{name:/Server document requests 301/}).getAttribute("aria-current")).toBe("page");
  expect(within(screen.getByRole("region",{name:"Top routes"})).getAllByText("Home")).toHaveLength(1);
});

it("never substitutes single-project data when the workspace request fails or is forbidden", async () => {
  workspace();
  vi.mocked(dashboardApiFetch).mockResolvedValueOnce(Response.json({}, {status:503})).mockResolvedValueOnce(Response.json({}, {status:403}));
  render(await Page({searchParams:Promise.resolve({...fromTo(),projectScope:"all"})}));
  expect(screen.getByRole("alert").textContent).toContain("does not mean zero");
  cleanup();
  render(await Page({searchParams:Promise.resolve({...fromTo(),projectScope:"all"})}));
  expect(screen.getByText("Workspace Web Analytics access required.")).toBeTruthy();
  expect(loadWebAnalytics).not.toHaveBeenCalled();
  expect(loadServerCounts).not.toHaveBeenCalled();
});

it("shows aggregate measurements and only current-workspace projects in Overview", async () => {
  report();
  const range = parseOverviewTimeRangeOrDefault({range:"1h"});
  render(await WorkspaceOverview({range,params:{range:"1h",projectScope:"all"}}));
  const summary=within(screen.getByRole("region",{name:"Web Analytics"}));
  expect(summary.getByText("47")).toBeTruthy();
  expect(summary.getByText("301")).toBeTruthy();
  expect(summary.getByRole("link",{name:"Open Web Analytics"}).getAttribute("href")).toContain("projectScope=all");
  expect(screen.getByText("Project A")).toBeTruthy();
  expect(screen.getByText("Project B")).toBeTruthy();
  expect(screen.queryByText("Cross-org project")).toBeNull();
  expect(screen.getByText(/These project metrics are not combined here/)).toBeTruthy();
  expect(loadWebAnalytics).not.toHaveBeenCalled();
});
