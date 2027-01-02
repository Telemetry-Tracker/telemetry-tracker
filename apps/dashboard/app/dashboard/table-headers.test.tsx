import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./actions", () => ({
  fetchAuditLogAction: vi.fn(),
  saveNotificationPreferencesAction: vi.fn(),
  listProjectSourceMapsAction: vi.fn(async () => ({
    ok: true,
    artifacts: [{ id: "a", bundleUrl: "app.js", byteSize: 1, sha256: "abc", createdAt: "2026-01-01T00:00:00Z" }],
  })),
}));

import { CheckInsClient } from "./checkins/CheckInsClient";
import { AuditSettingsClient } from "./settings/audit/AuditSettingsClient";
import { NotificationsSettingsClient } from "./settings/notifications/NotificationsSettingsClient";
import { SourceMapsSettingsClient } from "./settings/source-maps/SourceMapsSettingsClient";

afterEach(cleanup);

function expectColumnHeaders(names: string[]) {
  const headers = screen.getAllByRole("columnheader");
  expect(headers.map((h) => h.textContent)).toEqual(names);
  headers.forEach((h) => expect(h.getAttribute("scope")).toBe("col"));
}

describe("dashboard table column headers", () => {
  it("scopes check-ins headers, including Actions", () => {
    render(<CheckInsClient initial={{ monitors: [], canEdit: false, evaluator: "ok", apiBaseUrl: "" }} />);
    expectColumnHeaders(["Name", "Status", "Schedule", "Last check-in", "Next expected", "Actions"]);
  });

  it("scopes audit log headers", () => {
    const event = { id: "e", createdAt: "2026-01-01T00:00:00Z", actorEmail: "a@b.co", action: "x", metadata: {} };
    render(<AuditSettingsClient organizationId="o" initialEvents={[event as never]} initialNextCursor={null} />);
    expectColumnHeaders(["Time", "Actor", "Action", "Target"]);
  });

  it("scopes notification routing headers", () => {
    const row = { inapp: true, email: true };
    const preferences = {
      channels: row,
      routing: { issues: row, billing: row, team: row, alerts: row },
      quietHours: { enabled: false, startHour: 22, endHour: 7, timezone: "UTC" },
      digest: "off",
      mutedUntil: null,
    };
    render(<NotificationsSettingsClient initialPreferences={preferences as never} />);
    expectColumnHeaders(["Category", "In-app", "Email"]);
  });

  it("scopes source map headers", async () => {
    render(<SourceMapsSettingsClient initialApp="web" initialRelease="1.0.0" />);
    fireEvent.click(screen.getByRole("button", { name: "List maps" }));
    await screen.findByRole("table");
    expectColumnHeaders(["Bundle", "Size", "SHA-256", "Uploaded"]);
  });
});