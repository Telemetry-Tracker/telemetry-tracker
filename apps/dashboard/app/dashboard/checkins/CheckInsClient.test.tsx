import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const { action, save } = vi.hoisted(() => ({ action: vi.fn(), save: vi.fn() }));
vi.mock("./actions", () => ({ checkInAction: action, saveCheckInAction: save }));
vi.mock("./webhooks", () => ({ loadCheckInWebhooks: async () => [] }));
import { CheckInsClient } from "./CheckInsClient";
const monitor = { id: "m", name: "Backup", status: "UP", schedule_type: "INTERVAL" as const, interval_seconds: 300, cron_expr: null, timezone: "UTC", grace_seconds: 60, max_runtime_seconds: null, destination_ids: [], last_ping_at: null, next_due_at: null, checkin_path: "/checkin/secret" };
afterEach(() => { cleanup(); vi.clearAllMocks(); });
describe("Check-ins dashboard", () => {
  it("shows status and history but no secret controls to viewers", () => {
    render(<CheckInsClient initial={{ monitors: [monitor], canEdit: false, evaluator: "ok", apiBaseUrl: "https://api.example" }} />);
    expect(screen.getByText("Backup")).toBeTruthy(); expect(screen.getByText("UP")).toBeTruthy(); expect(screen.getByRole("button", { name: "History" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "URL" })).toBeNull(); expect(screen.queryByRole("button", { name: "Rotate URL" })).toBeNull(); expect(screen.queryByRole("button", { name: "Create monitor" })).toBeNull(); expect(screen.queryByDisplayValue(/checkin/)).toBeNull();
  });
  it("shows the evaluator warning when stale", () => {
    render(<CheckInsClient initial={{ monitors: [], canEdit: false, evaluator: "unavailable", apiBaseUrl: "https://api.example" }} />);
    expect(screen.getByRole("alert").textContent).toContain("evaluator is unavailable");
  });
  it("preserves the public URL base across a refresh", async () => {
    action.mockResolvedValue({ monitors: [monitor], canEdit: true, evaluator: "ok" });
    render(<CheckInsClient initial={{ monitors: [monitor], canEdit: true, evaluator: "ok", apiBaseUrl: "https://custom-api.example/" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "URL" }));
    expect((screen.getByLabelText("Secret check-in URL") as HTMLInputElement).value).toBe("https://custom-api.example/checkin/secret");
  });
  it("focuses an invalid time zone, keeps the draft, and then saves the corrected schedule", async () => {
    save.mockResolvedValue({ ok: true });
    action.mockResolvedValue({ monitors: [], canEdit: true, evaluator: "ok" });
    render(<CheckInsClient initial={{ monitors: [], canEdit: true, evaluator: "ok", apiBaseUrl: "https://api.example" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Create monitor" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Nightly backup" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Schedule type" }), { target: { value: "CRON" } });
    const zone = screen.getByRole<HTMLInputElement>("textbox", { name: "IANA time zone" });
    fireEvent.change(zone, { target: { value: "Not/AZone" } });
    const saveButton = screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
    await waitFor(() => expect(saveButton.disabled).toBe(false));
    fireEvent.click(saveButton);
    expect(document.activeElement).toBe(zone);
    expect(zone.getAttribute("aria-invalid")).toBe("true");
    expect(zone.value).toBe("Not/AZone");
    expect(save).not.toHaveBeenCalled();
    fireEvent.change(zone, { target: { value: "Europe/Ljubljana" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("status")).textContent).toBe("Monitor created.");
    expect(save).toHaveBeenCalledWith(null, expect.objectContaining({ name: "Nightly backup", timezone: "Europe/Ljubljana" }));
  });

  it.each(["CRON", "INTERVAL"] as const)("sends only %s schedule fields when the hidden draft is invalid", async (type) => {
    save.mockResolvedValue({ ok: true });
    action.mockResolvedValue({ monitors: [], canEdit: true, evaluator: "ok" });
    render(<CheckInsClient initial={{ monitors: [], canEdit: true, evaluator: "ok", apiBaseUrl: "https://api.example" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Create monitor" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Nightly backup" } });
    const schedule = screen.getByRole("combobox", { name: "Schedule type" });
    const button = screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
    await waitFor(() => expect(button.disabled).toBe(false));

    if (type === "CRON") {
      const interval = screen.getByRole("spinbutton", { name: /Interval/ });
      fireEvent.change(interval, { target: { value: "300.5" } });
      fireEvent.click(button);
      expect(screen.getByText("Enter a whole number of seconds.")).toBeTruthy();
      expect(document.activeElement).toBe(interval);
      expect(save).not.toHaveBeenCalled();
    } else {
      fireEvent.change(schedule, { target: { value: "CRON" } });
      fireEvent.change(screen.getByRole("textbox", { name: "IANA time zone" }), { target: { value: "Not/AZone" } });
    }

    fireEvent.change(schedule, { target: { value: type } });
    fireEvent.click(button);
    await screen.findByText("Monitor created.");
    const payload = save.mock.calls[0]?.[1];
    if (type === "CRON") {
      expect(payload).toMatchObject({ schedule_type: type, cron_expr: "*/5 * * * *", timezone: "UTC" });
      expect(payload).not.toHaveProperty("interval_seconds");
    } else {
      expect(payload).toMatchObject({ schedule_type: type, interval_seconds: 300 });
      expect(payload).not.toHaveProperty("cron_expr");
      expect(payload).not.toHaveProperty("timezone");
    }
  });

});
