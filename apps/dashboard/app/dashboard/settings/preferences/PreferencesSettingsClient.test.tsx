import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { saveDashboardPreferencesAction } from "@/app/dashboard/actions";
import { DEFAULT_DASHBOARD_PREFERENCES } from "@/lib/dashboard-preferences-shared";
import { PreferencesSettingsClient } from "./PreferencesSettingsClient";

vi.mock("@/app/dashboard/actions", () => ({ saveDashboardPreferencesAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(cleanup);

it("preserves a changed preference after an API failure and permits a retry", async () => {
  const saved = { ...DEFAULT_DASHBOARD_PREFERENCES, defaultTimeRange: "30d" as const };
  vi.mocked(saveDashboardPreferencesAction)
    .mockResolvedValueOnce({ ok: false, error: "Could not save your settings." })
    .mockResolvedValueOnce({ ok: true, preferences: saved });
  render(<PreferencesSettingsClient initialPreferences={DEFAULT_DASHBOARD_PREFERENCES} />);
  const button = screen.getByRole<HTMLButtonElement>("button", { name: "Save changes" });
  expect(button.disabled).toBe(true);
  expect(screen.getByText("No unsaved changes.")).toBeTruthy();
  const choice = screen.getByRole<HTMLSelectElement>("combobox", { name: "Default time range" });
  fireEvent.change(choice, { target: { value: "30d" } });
  fireEvent.click(button);
  expect((await screen.findByRole("alert")).textContent).toContain("Could not save");
  expect(choice.value).toBe("30d");
  fireEvent.click(button);
  expect((await screen.findByRole("status")).textContent).toContain("Preferences saved.");
  expect(saveDashboardPreferencesAction).toHaveBeenLastCalledWith(saved);
});
