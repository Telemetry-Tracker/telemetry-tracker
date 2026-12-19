import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dashboardApiFetch } from "@/lib/dashboard-api";
import { dailyUniqueReportSchema, DAILY_UNIQUE_TITLE, finalizedUniqueWindow } from "./model";
import { DailyUniqueReportCard } from "./Report";
import { DailyUniqueSettingsStatus } from "./Settings";
import { loadDailyUniqueSettings } from "./load";

vi.mock("@/lib/dashboard-api", () => ({ dashboardApiFetch: vi.fn() }));

const project = { id: "00000000-0000-4000-8000-000000000001", name: "Synthetic fixture", organizationId: "00000000-0000-4000-8000-000000000002" };
const path = `/api/v1/projects/${project.id}/daily-unique-visitors`;
const owner = { available: true, enabled: false, canManageSettings: true };
const window = { from: "2026-12-10", to: "2026-12-17" };
const report = { ...window, days: [
  { day: "2026-12-17", status: "available", estimate: 0 },
  { day: "2026-12-16", status: "available", estimate: 1 },
  { day: "2026-12-15", status: "available", estimate: 2 },
  { day: "2026-12-14", status: "no_data", estimate: null },
  { day: "2026-12-13", status: "incomplete", estimate: null },
  { day: "2026-12-12", status: "available", estimate: 8 },
  { day: "2026-12-11", status: "available", estimate: 11 },
  { day: "2026-12-10", status: "available", estimate: 22 },
] };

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
      [{ ...report.days[0], estimate: -1 }],
      [{ ...report.days[0], estimate: null }],
      [report.days[0], report.days[0]],
      [{ ...report.days[0], day: "2026-12-18" }],
    ]) expect(dailyUniqueReportSchema.safeParse({ ...window, days }).success).toBe(false);
  });

  it("shows owner-only 0, 1, and 2 as finalized estimates, while blank states remain distinct and history remains while off", async () => {
    vi.mocked(dashboardApiFetch).mockResolvedValueOnce(Response.json(owner)).mockResolvedValueOnce(Response.json(report));
    render(await DailyUniqueReportCard({ project, window }));
    const card = within(screen.getByRole("region", { name: DAILY_UNIQUE_TITLE }));
    expect(card.getByText(/Collection is off/)).toBeTruthy();
    expect(card.getByText("Private · Project owners only")).toBeTruthy();
    for (const [day, value] of [["17", "0"], ["16", "1"], ["15", "2"]]) {
      const row = within(card.getByRole("row", { name: new RegExp(`2026-12-${day}`) }));
      expect(row.getByText(value, { exact: true })).toBeTruthy();
    }
    expect(card.getByText("Incomplete day")).toBeTruthy();
    expect(card.getByText("No data")).toBeTruthy();
    expect(card.queryByText("44", { exact: true })).toBeNull();
    expect(card.queryByRole("button", { name: /enable|turn off/i })).toBeNull();
    fireEvent.click(card.getByRole("button", { name: "Older days" }));
    expect(card.getByText("22")).toBeTruthy();
    expect(card.queryByText("0", { exact: true })).toBeNull();
    expect(dashboardApiFetch).toHaveBeenNthCalledWith(2, path + "?from=2026-12-10&to=2026-12-17", undefined, { organizationIdOverride: project.organizationId, projectIdOverride: project.id });
  });

  it("hides private reports when ACL cannot confirm ownership and never fetches estimate rows", async () => {
    for (const response of [new Response(null, { status: 403 }), new Response(null, { status: 404 }), Response.json({ ...owner, canManageSettings: false })]) {
      vi.mocked(dashboardApiFetch).mockResolvedValueOnce(response);
      render(await DailyUniqueReportCard({ project, window }));
      expect(screen.queryByRole("region", { name: DAILY_UNIQUE_TITLE })).toBeNull();
      expect(dashboardApiFetch).toHaveBeenCalledExactlyOnceWith(path + "/settings", undefined, { organizationIdOverride: project.organizationId, projectIdOverride: project.id });
      cleanup();
      vi.clearAllMocks();
    }
  });

  it("does not hide authorized finalized history when the host is pending or approval is absent", async () => {
    for (const readiness of ["pending", "unapproved"] as const) {
      vi.mocked(dashboardApiFetch).mockResolvedValueOnce(Response.json({
        ...owner, available: false, active: false, canManageSettings: false, readiness, firstEligibleDay: null,
      })).mockResolvedValueOnce(Response.json(report));
      render(await DailyUniqueReportCard({ project, window }));
      expect(screen.getByText(/Collection is off/)).toBeTruthy();
      expect(screen.getByRole("table", { name: /Daily unique visitor estimates/ })).toBeTruthy();
      expect(dashboardApiFetch).toHaveBeenCalledTimes(2);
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

describe("owner-only read-only status", () => {
  const view = { canManageSettings: false };
  it("distinguishes unapproved, host pending, ready but off, and unknown legacy states", () => {
    const { rerender } = render(<DailyUniqueSettingsStatus settings={{ ...owner, ...view, enabled: false, available: false, active: false, readiness: "unapproved", firstEligibleDay: null }} />);
    expect(screen.getByText("Collection: off")).toBeTruthy();
    expect(screen.getByText(/Waiting for approval/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<DailyUniqueSettingsStatus settings={{ ...owner, ...view, available: false, enabled: true, active: false, readiness: "pending", firstEligibleDay: "2026-12-20" }} />);
    expect(screen.getByText("Collection: off")).toBeTruthy();
    expect(screen.getByText(/Waiting for the hosting connection/)).toBeTruthy();
    rerender(<DailyUniqueSettingsStatus settings={{ ...owner, ...view, available: true, enabled: false, active: false, readiness: "ready", firstEligibleDay: null }} />);
    expect(screen.getByText(/hosting connection is ready/)).toBeTruthy();
    rerender(<DailyUniqueSettingsStatus settings={owner} />);
    expect(screen.getByText("Readiness has not been confirmed.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(dashboardApiFetch).not.toHaveBeenCalled();
  });

  it("shows a first eligible UTC day without suggesting activity before the server marks it active", () => {
    const scheduled = { ...owner, ...view, enabled: true, available: true, active: false, readiness: "ready" as const, firstEligibleDay: "2026-12-20" };
    const { rerender } = render(<DailyUniqueSettingsStatus settings={scheduled} />);
    expect(screen.getByText("Collection: scheduled")).toBeTruthy();
    expect(screen.getByText("2026-12-20").getAttribute("datetime")).toBe("2026-12-20");
    expect(screen.getByText(/cannot appear until after that day is finalized/)).toBeTruthy();
    expect(screen.queryByText("Collection: on")).toBeNull();
    rerender(<DailyUniqueSettingsStatus settings={{ ...scheduled, active: true }} />);
    expect(screen.getByText("Collection: on")).toBeTruthy();
    expect(screen.getByText(/Read-only here/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(dashboardApiFetch).not.toHaveBeenCalled();
  });

  it("accepts new owner read-only GET shape, and never opens Settings status to a denied viewer or legacy non-owner shape", async () => {
    const ready = { ...owner, ...view, readiness: "ready" as const, active: false, firstEligibleDay: null };
    vi.mocked(dashboardApiFetch).mockResolvedValueOnce(Response.json(ready)).mockResolvedValueOnce(new Response(null, { status: 403 }));
    expect(await loadDailyUniqueSettings(project)).toEqual({ state: "ready", settings: ready });
    expect(await loadDailyUniqueSettings(project)).toEqual({ state: "forbidden" });
    render(<DailyUniqueSettingsStatus settings={{ ...owner, ...view }} />);
    expect(screen.queryByRole("region", { name: DAILY_UNIQUE_TITLE })).toBeNull();
    expect(vi.mocked(dashboardApiFetch).mock.calls.every((call) => call[1] === undefined)).toBe(true);
  });
});
