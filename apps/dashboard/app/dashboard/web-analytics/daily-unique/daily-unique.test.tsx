import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dashboardApiFetch } from "@/lib/dashboard-api";
import { revalidatePath } from "next/cache";
import { activeAnalyticsProject } from "../server";
import { dailyUniqueReportSchema, DAILY_UNIQUE_TITLE, finalizedUniqueWindow } from "./model";
import { DailyUniqueReportCard } from "./Report";
import { DailyUniqueSettingsEditor } from "./Settings";
import { saveDailyUniqueSettings } from "./actions";

vi.mock("@/lib/dashboard-api", () => ({ dashboardApiFetch: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../server", () => ({ activeAnalyticsProject: vi.fn() }));

const project = { id: "00000000-0000-4000-8000-000000000001", name: "Synthetic fixture", organizationId: "00000000-0000-4000-8000-000000000002" };
const path = `/api/v1/projects/${project.id}/daily-unique-visitors`;
const owner = { available: true, enabled: false, canManageSettings: true };
const window = { from: "2026-12-10", to: "2026-12-17" };
const report = { ...window, days: [
  { day: "2026-12-17", status: "available", estimate: 10 },
  { day: "2026-12-16", status: "suppressed", estimate: null },
  { day: "2026-12-15", status: "incomplete", estimate: null },
  { day: "2026-12-14", status: "no_data", estimate: null },
  { day: "2026-12-13", status: "available", estimate: 19 },
  { day: "2026-12-12", status: "available", estimate: 15 },
  { day: "2026-12-11", status: "available", estimate: 11 },
  { day: "2026-12-10", status: "available", estimate: 22 },
] };

beforeEach(() => { vi.mocked(activeAnalyticsProject).mockResolvedValue(project); });
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("finalized UTC days only", () => {
  it("uses yesterday through the ninety complete days available, clamps explicit ranges and rejects the current day", () => {
    const now = new Date("2026-12-19T23:59:59Z");
    expect(finalizedUniqueWindow(7, null, now)).toEqual({ from: "2026-12-12", to: "2026-12-18" });
    expect(finalizedUniqueWindow(90, null, now)).toEqual({ from: "2026-09-20", to: "2026-12-18" });
    expect(finalizedUniqueWindow(30, { from: "2026-09-19", to: "2026-12-19" }, now)).toEqual({ from: "2026-09-20", to: "2026-12-18" });
    expect(finalizedUniqueWindow(7, { from: "2026-12-19", to: "2026-12-19" }, now)).toBeNull();
    expect(finalizedUniqueWindow(7, { from: "2026-11-31", to: "2026-12-19" }, now)).toBeNull();
  });

  it("validates the combination of status and estimate and refuses duplicate/beyond-range days", () => {
    expect(dailyUniqueReportSchema.safeParse(report).success).toBe(true);
    for (const days of [
      [{ ...report.days[0], status: "suppressed" }],
      [{ ...report.days[0], estimate: 9 }],
      [{ ...report.days[0], estimate: null }],
      [report.days[0], report.days[0]],
      [{ ...report.days[0], day: "2026-12-18" }],
    ]) expect(dailyUniqueReportSchema.safeParse({ ...window, days }).success).toBe(false);
  });

  it("renders independent estimates for members and retained history while off without any edit control or grand total", async () => {
    vi.mocked(dashboardApiFetch).mockResolvedValueOnce(Response.json({ ...owner, canManageSettings: false })).mockResolvedValueOnce(Response.json(report));
    render(await DailyUniqueReportCard({ project, window }));
    const card = within(screen.getByRole("region", { name: DAILY_UNIQUE_TITLE }));
    expect(card.getByText(/Collection is off/)).toBeTruthy();
    expect(card.getByText("10", {exact: true})).toBeTruthy();
    expect(card.getByText(/not a guarantee of anonymity/)).toBeTruthy();
    expect(card.getByText("Below 10 · estimate withheld")).toBeTruthy();
    expect(card.getByText("Incomplete day")).toBeTruthy();
    expect(card.getByText("No data")).toBeTruthy();
    expect(card.queryByText("0", { exact: true })).toBeNull();
    expect(card.queryByText("77", { exact: true })).toBeNull();
    expect(card.queryByRole("button", { name: /enable|turn off/i })).toBeNull();
    fireEvent.click(card.getByRole("button", { name: "Older days" }));
    expect(card.getByText("22")).toBeTruthy();
    expect(card.queryByText("10")).toBeNull();
    expect(dashboardApiFetch).toHaveBeenNthCalledWith(2, path + "?from=2026-12-10&to=2026-12-17", undefined, { organizationIdOverride: project.organizationId, projectIdOverride: project.id });
  });

  it("leaves unapproved or not-installed estimates unavailable without requesting a report", async () => {
    for (const response of [new Response(null, { status: 404 }), Response.json({ ...owner, available: false })]) {
      vi.mocked(dashboardApiFetch).mockResolvedValueOnce(response);
      render(await DailyUniqueReportCard({ project, window }));
      expect(screen.getByText("This measurement is not available for this project.")).toBeTruthy();
      expect(dashboardApiFetch).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("table")).toBeNull();
      cleanup();
      vi.clearAllMocks();
    }
  });

  it("never fetches or shows current-window estimates when no complete UTC day qualifies", async () => {
    vi.mocked(dashboardApiFetch).mockResolvedValueOnce(Response.json(owner));
    render(await DailyUniqueReportCard({ project, window: null }));
    expect(screen.getByText(/No complete UTC days/)).toBeTruthy();
    expect(dashboardApiFetch).toHaveBeenCalledTimes(1);
  });
});

describe("owner-only collection settings", () => {
  it("capability-locked owner cannot turn on collection; viewers cannot open controls", async () => {
    render(<DailyUniqueSettingsEditor projectId={project.id} settings={{ ...owner, available: false }} />);
    const button = screen.getByRole("button", { name: "Enable daily visitor estimation" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(dashboardApiFetch).not.toHaveBeenCalled();
    cleanup();
    render(<DailyUniqueSettingsEditor projectId={project.id} settings={{ ...owner, canManageSettings: false }} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/Only a project owner/)).toBeTruthy();
  });

  it("keeps collection off until one explicit owner edit and then sends only the boolean", async () => {
    vi.mocked(dashboardApiFetch).mockResolvedValueOnce(Response.json(owner)).mockResolvedValueOnce(Response.json({ ...owner, enabled: true }));
    render(<DailyUniqueSettingsEditor projectId={project.id} settings={owner} />);
    expect(screen.getByText("Collection: off")).toBeTruthy();
    expect(screen.getByText(/Daily estimates below 10 are withheld/)).toBeTruthy();
    expect(screen.getByText(/Turning this on is not visitor consent/)).toBeTruthy();
    expect(dashboardApiFetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Enable daily visitor estimation" }));
    await waitFor(() => expect(screen.getByText("Collection: on")).toBeTruthy());
    expect(dashboardApiFetch).toHaveBeenNthCalledWith(2, path + "/settings",
      { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: true }) },
      { organizationIdOverride: project.organizationId, projectIdOverride: project.id });
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard/settings/web-analytics");
  });

  it("rejects stale project and extra fields before GET, checks owner and capability before PUT", async () => {
    expect(await saveDailyUniqueSettings(project.organizationId, { enabled: true })).toMatchObject({ ok: false });
    expect(await saveDailyUniqueSettings(project.id, { enabled: true, differentMetric: true })).toMatchObject({ ok: false });
    expect(dashboardApiFetch).not.toHaveBeenCalled();
    vi.mocked(dashboardApiFetch).mockResolvedValueOnce(Response.json({ ...owner, canManageSettings: false }));
    expect(await saveDailyUniqueSettings(project.id, { enabled: true })).toMatchObject({ ok: false });
    vi.mocked(dashboardApiFetch).mockResolvedValueOnce(Response.json({ ...owner, available: false }));
    expect(await saveDailyUniqueSettings(project.id, { enabled: true })).toMatchObject({ ok: false });
    expect(vi.mocked(dashboardApiFetch).mock.calls.every((call) => call[1] === undefined)).toBe(true);
  });
});
