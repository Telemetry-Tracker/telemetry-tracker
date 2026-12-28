import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DashboardKeyboardShortcuts } from "./DashboardKeyboardShortcuts";

const navigation = vi.hoisted(() => ({ push: vi.fn(), isPending: false }));
vi.mock("@/lib/use-dashboard-navigation", () => ({
  useDashboardNavigation: () => navigation,
}));

afterEach(() => cleanup());

it("announces the Go to hint through a live region that is always mounted", () => {
  render(<DashboardKeyboardShortcuts />);
  const status = screen.getByRole("status");
  expect(status.textContent).toBe("");

  fireEvent.keyDown(window, { key: "g" });
  expect(status.textContent).toContain("Go to");

  fireEvent.keyDown(window, { key: "i" });
  expect(status.textContent).toBe("");
  expect(navigation.push).toHaveBeenCalledTimes(1);
});