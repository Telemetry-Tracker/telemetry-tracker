import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TimeRangePicker } from "@/app/components/dashboard/TimeRangePicker";

const pushMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/use-dashboard-navigation", () => ({
  useDashboardNavigation: () => ({ push: pushMock, isPending: false }),
}));

afterEach(() => {
  cleanup();
  pushMock.mockReset();
});

const BASE_RANGE = {
  key: "24h",
  label: "Last 24 hours",
  shortLabel: "24H",
  gte: "2026-12-29T00:00:00.000Z",
  lte: "2026-12-30T00:00:00.000Z",
};

describe("TimeRangePicker", () => {
  it("exposes accessible name on custom relative input and aria-pressed on active preset", () => {
    render(
      <TimeRangePicker
        path="/dashboard/events"
        currentParams={{}}
        range={BASE_RANGE}
        includeAll
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Filter time range" }));

    const customInput = screen.getByRole("textbox", {
      name: "Custom relative time range",
    });
    expect(customInput).toBeTruthy();

    expect(
      screen.getByRole("button", { name: "24 hours" }).getAttribute("aria-pressed")
    ).toBe("true");
    expect(
      screen.getByRole("button", { name: "7 days" }).getAttribute("aria-pressed")
    ).toBe("false");
    expect(
      screen
        .getByRole("button", { name: "No date filter (all rows)" })
        .getAttribute("aria-pressed")
    ).toBe("false");
    expect(
      screen.getByRole("button", { name: "Absolute date" }).getAttribute("aria-pressed")
    ).toBe("false");
  });

  it("sets aria-pressed on No date filter and Absolute date when active", () => {
    const { rerender } = render(
      <TimeRangePicker
        path="/dashboard/events"
        currentParams={{ range: "none" }}
        range={{ ...BASE_RANGE, key: "none", label: "All rows", shortLabel: "All" }}
        includeAll
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Filter time range" }));

    expect(
      screen
        .getByRole("button", { name: "No date filter (all rows)" })
        .getAttribute("aria-pressed")
    ).toBe("true");
    expect(
      screen.getByRole("button", { name: "24 hours" }).getAttribute("aria-pressed")
    ).toBe("false");

    rerender(
      <TimeRangePicker
        path="/dashboard/events"
        currentParams={{ from: "2026-12-01", to: "2026-12-10" }}
        range={{ ...BASE_RANGE, key: "absolute", label: "Dec 1 – Dec 10", shortLabel: "Custom" }}
        includeAll
      />
    );

    expect(
      screen.getByRole("button", { name: "Absolute date" }).getAttribute("aria-pressed")
    ).toBe("true");
    expect(
      screen
        .getByRole("button", { name: "No date filter (all rows)" })
        .getAttribute("aria-pressed")
    ).toBe("false");
    expect(
      screen.getByRole("button", { name: "24 hours" }).getAttribute("aria-pressed")
    ).toBe("false");
  });

  it("submits custom relative time ranges via the labeled input", () => {
    render(
      <TimeRangePicker
        path="/dashboard/events"
        currentParams={{ range: "24h" }}
        range={BASE_RANGE}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Filter time range" }));
    const customInput = screen.getByRole("textbox", {
      name: "Custom relative time range",
    });
    fireEvent.change(customInput, { target: { value: "4d" } });
    fireEvent.keyDown(customInput, { key: "Enter" });

    expect(pushMock).toHaveBeenCalledWith("/dashboard/events?range=4d");
  });
});
