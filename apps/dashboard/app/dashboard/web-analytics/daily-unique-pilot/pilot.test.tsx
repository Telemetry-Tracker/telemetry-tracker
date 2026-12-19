import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { dashboardApiFetch } from "@/lib/dashboard-api";
import { activeAnalyticsProject } from "../server";
import Page from "./page";
import { loadDailyUniqueSettings } from "./load";
import { DailyUniqueSettingsStatus } from "./Settings";

vi.mock("@/lib/dashboard-api", () => ({ dashboardApiFetch: vi.fn() }));
vi.mock("../server", () => ({ activeAnalyticsProject: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));

const project = { id: "00000000-0000-4000-8000-000000000001", organizationId: "00000000-0000-4000-8000-000000000002", name: "Pilot owner project" };
const disabled = { available:false, enabled:false, canManageSettings:false as const, active:false, readiness:"unapproved" as const, collectionMode:"owner-consented-pilot" as const };

afterEach(() => { cleanup(); vi.resetAllMocks(); });
it("does not fetch data if the scope has changed or its exact project is missing", async () => {
  vi.mocked(activeAnalyticsProject).mockResolvedValue(project);
  await expect(Page({searchParams:Promise.resolve({project:"other"})})).rejects.toThrow("NOT_FOUND");
  await expect(Page({searchParams:Promise.resolve({})})).rejects.toThrow("NOT_FOUND");
  expect(dashboardApiFetch).not.toHaveBeenCalled();
});
it("denies a non-owner, unconfigured project, and any non-pilot backend shape", async () => {
  vi.mocked(activeAnalyticsProject).mockResolvedValue(project);
  for (const status of [403,404]) {
    vi.mocked(dashboardApiFetch).mockResolvedValueOnce(new Response(null,{status}));
    await expect(Page({searchParams:Promise.resolve({project:project.id})})).rejects.toThrow("NOT_FOUND");
  }
  vi.mocked(dashboardApiFetch).mockResolvedValueOnce(Response.json({...disabled, collectionMode:"reviewed-general"}));
  expect(await loadDailyUniqueSettings(project)).toEqual({state:"error"});
  expect(dashboardApiFetch).toHaveBeenCalledTimes(3);
});
it("renders an owner's prior pilot count with its switch off, separate from ordinary analytics", async () => {
  vi.mocked(activeAnalyticsProject).mockResolvedValue(project);
  vi.mocked(dashboardApiFetch).mockImplementation(async path => {
    expect(path).toContain(`/projects/${project.id}/daily-unique-visitors`);
    if (path.endsWith("/settings")) return Response.json(disabled);
    const query=new URLSearchParams(path.split("?")[1]);
    return Response.json({collectionMode:"owner-consented-pilot",from:query.get("from"),to:query.get("to"),days:[{day:query.get("to"),status:"available",estimate:1}]});
  });
  const result = await Page({searchParams:Promise.resolve({project:project.id})});
  const card = result.props.children[1];
  render(<><DailyUniqueSettingsStatus projectId={project.id} settings={disabled} />{await card.type(card.props)}</>);
  expect(screen.getByText("Collection: off")).toBeTruthy();
  expect(screen.getByRole("link",{name:"Open private pilot results"}).getAttribute("href")).toContain(project.id);
  expect(within(screen.getByRole("table")).getByRole("cell",{name:"1"})).toBeTruthy();
  expect(screen.getByText(/results are not added/)).toBeTruthy();
  expect(dashboardApiFetch).toHaveBeenCalledTimes(2);
});
