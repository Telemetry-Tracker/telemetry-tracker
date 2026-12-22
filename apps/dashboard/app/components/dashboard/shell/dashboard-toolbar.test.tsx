import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { showsDashboardAppEnv } from "@/lib/dashboard-filter-toolbar";
import { DashboardChrome } from "./DashboardChrome";
import { NavScopePickers } from "./NavScopePickers";

const location = vi.hoisted(() => ({ pathname:"/dashboard/overview", query:"" }));
const navigation = vi.hoisted(() => ({ push: vi.fn(), markScopeRendered:vi.fn(), isPending:false }));
vi.mock("next/navigation", () => ({
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.query),
}));
vi.mock("@/lib/use-dashboard-navigation", () => ({
  DashboardNavigationScopeAck: () => null,
  useDashboardNavigation: () => navigation,
  useDashboardNavLinkProps: (href: string) => ({ href }),
}));
vi.mock("./TopNavAppSwitcher", () => ({ TopNavAppSwitcher: () => <button>App</button> }));
vi.mock("./DashboardEnvSelector", () => ({ DashboardEnvSelector: () => <button>Environment</button> }));
vi.mock("./TopNavProjectSwitcher", () => ({ TopNavProjectSwitcher: () => <button>Project</button> }));
vi.mock("./TopNavOrgSwitcher", () => ({ TopNavOrgSwitcher: () => <button>Workspace</button> }));
vi.mock("./DashboardQuickActions", () => ({ DashboardQuickActions: () => <button>Create</button> }));
vi.mock("./DashboardUserMenu", () => ({ DashboardUserMenu: () => null }));

const controls = {
  organizations: [{id:"org",name:"Workspace"}], currentOrganizationId:"org",
  projects:[{id:"project",name:"Project",slug:"project"}], currentProjectId:"project",
  environments:["production"], apps:["dashboard"], projectNavSummaries:{}, appNavSummaries:{},
};

function shell(pathname: string, query = "", palette = false) {
  location.pathname = pathname; location.query = query;
  render(<DashboardChrome currentOrganizationId="org" currentProjectId="project" user={null} commandPaletteEnabled={palette}
    sidebarWorkspace={<NavScopePickers {...controls} variant="sidebar" />}
    headerScope={<NavScopePickers {...controls} variant="header" />}
    notificationsSlot={<button aria-label="Notifications">Bell</button>} />);
  return within(screen.getByRole("banner"));
}

afterEach(() => cleanup());

it("keeps the project selector and extra actions out of the navbar", () => {
  const toolbar = shell("/dashboard/overview");
  expect(toolbar.getByRole("button", {name:"App"})).toBeTruthy();
  expect(toolbar.getByRole("button", {name:"Environment"})).toBeTruthy();
  expect(toolbar.getByRole("button", {name:"Notifications"})).toBeTruthy();
  expect(toolbar.queryByRole("button", {name:/Project|Create|Search dashboard/})).toBeNull();
  expect(toolbar.queryByRole("link", {name:"Documentation"})).toBeNull();
  expect(toolbar.getByRole("button", {name:"Open navigation"}).getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(toolbar.getByRole("button", {name:"Open navigation"}));
  const sidebar = within(screen.getByRole("complementary"));
  expect(sidebar.getByRole("button", {name:"Project"})).toBeTruthy();
  expect(sidebar.getByRole("button", {name:"Create"})).toBeTruthy();
  expect(sidebar.getByRole("link", {name:"Documentation"}).getAttribute("href")).toBe("/docs");
  expect(toolbar.getByRole("button", {name:"Open navigation"}).getAttribute("aria-expanded")).toBe("true");
  fireEvent.keyDown(document, {key:"Escape"});
  expect(toolbar.getByRole("button", {name:"Open navigation"}).getAttribute("aria-expanded")).toBe("false");
});

it.each([
  ["/dashboard/web-analytics", "days=7&app=stale"],
  ["/dashboard/web-analytics/server", "period=24h"],
  ["/dashboard/settings/web-analytics", ""],
  ["/dashboard/overview", "projectScope=all"],
  ["/dashboard/alerts", ""],
  ["/dashboard/notifications", ""],
  ["/dashboard/events/fixed-event", ""],
])("keeps visible but inactive App/Env and the bell when filters do not apply on %s", (path, query) => {
  const toolbar = shell(path, query);
  expect(toolbar.getByRole("button", {name:"Notifications"})).toBeTruthy();
  expect((toolbar.getByRole("button", {name:"App"}) as HTMLButtonElement).disabled).toBe(true);
  expect((toolbar.getByRole("button", {name:"Environment"}) as HTMLButtonElement).disabled).toBe(true);
  expect(toolbar.queryByRole("button", {name:/Project/})).toBeNull();
  const status = query === "projectScope=all" ? "Workspace-wide" : path.includes("/dashboard/web-analytics") ? "Project-wide" : "Not used here";
  expect(toolbar.getByText(status)).toBeTruthy();
  expect(toolbar.getByRole("button", {name:"App"}).getAttribute("aria-describedby")).toBeTruthy();
  if (query === "projectScope=all") {
    fireEvent.click(toolbar.getByRole("button", {name:"Open navigation"}));
    expect(within(screen.getByRole("complementary")).queryByRole("button", {name:"Create"})).toBeNull();
  }
});

it("keeps App and Env available for real report queries and a scope-aware issue", () => {
  const query = new URLSearchParams("app=api&environment=prod");
  expect(["overview","errors","events","search","sessions","visits","performance","releases"]
    .every(path=>showsDashboardAppEnv(`/dashboard/${path}`, query))).toBe(true);
  expect(showsDashboardAppEnv("/dashboard/errors/issue-id", query)).toBe(true);
  expect(showsDashboardAppEnv("/dashboard/sessions/fixed-session", query)).toBe(false);
  expect(showsDashboardAppEnv("/dashboard/settings/profile", query)).toBe(false);
});

it("preserves the enabled command palette shortcut even while the mobile sidebar is closed", () => {
  const toolbar = shell("/dashboard/overview", "", true);
  expect(toolbar.getByRole("button", {name:"Open navigation"}).getAttribute("aria-expanded")).toBe("false");
  fireEvent.keyDown(document, {key:"k", ctrlKey:true});
  expect(screen.getByRole("dialog",{name:"Command palette"}).parentElement?.parentElement).toBe(document.body);
  expect(toolbar.queryByRole("button",{name:"Search dashboard"})).toBeNull();
});
