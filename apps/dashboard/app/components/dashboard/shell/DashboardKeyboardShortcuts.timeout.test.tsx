import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DashboardKeyboardShortcuts } from "./DashboardKeyboardShortcuts";

const navigation = vi.hoisted(() => ({ push: vi.fn(), isPending: false }));
vi.mock("@/lib/use-dashboard-navigation", () => ({
  useDashboardNavigation: () => navigation,
}));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  navigation.isPending = false;
  cleanup();
  vi.useRealTimers();
  navigation.push.mockClear();
});

it("dismisses the Go to hint after 1.5 seconds", () => {
  render(<DashboardKeyboardShortcuts />);
  fireEvent.keyDown(window, { key: "g" });

  act(() => {
    vi.advanceTimersByTime(1499);
  });
  expect(screen.queryByText(/Go to/)).not.toBeNull();

  act(() => {
    vi.advanceTimersByTime(1);
  });
  expect(screen.queryByText(/Go to/)).toBeNull();
});

it("navigates and clears the timer on a valid second key", () => {
  render(<DashboardKeyboardShortcuts />);
  fireEvent.keyDown(window, { key: "g" });
  fireEvent.keyDown(window, { key: "i" });

  expect(navigation.push).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/Go to/)).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});

it("clears the timer when unmounted", () => {
  const { unmount } = render(<DashboardKeyboardShortcuts />);
  fireEvent.keyDown(window, { key: "g" });
  expect(vi.getTimerCount()).toBe(1);

  unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it("closes the Go to hint when navigation starts", () => {
  const { rerender } = render(<DashboardKeyboardShortcuts />);
  fireEvent.keyDown(window, { key: "g" });
  expect(screen.queryByText(/Go to/)).not.toBeNull();

  navigation.isPending = true;
  rerender(<DashboardKeyboardShortcuts />);

  expect(screen.queryByText(/Go to/)).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});

it("closes the shortcuts dialog when navigation starts", () => {
  const { rerender } = render(<DashboardKeyboardShortcuts />);
  fireEvent.keyDown(window, { key: "?" });
  expect(screen.queryByRole("dialog")).not.toBeNull();

  navigation.isPending = true;
  rerender(<DashboardKeyboardShortcuts />);

  expect(screen.queryByRole("dialog")).toBeNull();
});