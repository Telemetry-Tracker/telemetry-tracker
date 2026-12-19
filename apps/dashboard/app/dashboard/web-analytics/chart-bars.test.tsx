import { cleanup, createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { AnalyticsChartBars } from "./AnalyticsChartBars";
import { WebAnalyticsReport } from "./WebAnalyticsReport";

afterEach(cleanup);

const points = [
  { key: "unknown", label: "19:00 UTC", value: "No hourly data", style: {}, className: "" },
  { key: "zero", label: "20:00 UTC", value: "0 pageviews", style: {}, className: "" },
  { key: "partial", label: "21:00 UTC", value: "8 pageviews", status: "Partially measured hour", style: {}, className: "" },
];

function mouse(element: HTMLElement, type: "over" | "out") {
  const event = type === "over" ? createEvent.pointerOver(element) : createEvent.pointerOut(element);
  Object.defineProperty(event, "pointerType", { value: "mouse" });
  fireEvent(element, event);
}

it("shows the recorded hourly count on mouse hover and dismisses on leaving without clicking", () => {
  render(<AnalyticsChartBars points={points} />);
  const partial = screen.getByRole("button", { name: /8 pageviews/ });
  mouse(partial, "over");
  const values = within(screen.getByRole("status"));
  expect(values.getByText("21:00 UTC")).toBeTruthy();
  expect(values.getByText("8 pageviews")).toBeTruthy();
  expect(values.getByText("Partially measured hour")).toBeTruthy();
  expect(partial.querySelector('[data-chart-selection="selected"]')).toBeTruthy();
  expect(document.querySelectorAll('[data-chart-selection="dimmed"]')).toHaveLength(2);
  mouse(partial, "out");
  expect(screen.queryByRole("status")).toBeNull();
  expect(document.querySelector("[data-chart-selection]")).toBeNull();
});

it("toggles on taps, keeps measured zero distinct from unknown, and dismisses outside or on Escape", () => {
  render(<><AnalyticsChartBars points={points} /><button>Outside</button></>);
  const unknown = screen.getByRole("button", { name: /No hourly data/ });
  fireEvent.click(unknown, { detail: 1 });
  expect(within(screen.getByRole("status")).getByText("No hourly data")).toBeTruthy();
  fireEvent.click(unknown, { detail: 1 });
  expect(screen.queryByRole("status")).toBeNull();
  const zero = screen.getByRole("button", { name: /0 pageviews/ });
  fireEvent.click(zero, { detail: 1 });
  expect(within(screen.getByRole("status")).getByText("0 pageviews")).toBeTruthy();
  fireEvent.keyDown(zero, { key: "Escape" });
  expect(screen.queryByRole("status")).toBeNull();
  fireEvent.click(zero, { detail: 1 });
  fireEvent.pointerDown(screen.getByText("Outside"));
  expect(screen.queryByRole("status")).toBeNull();
});

it("exposes a single chart tab stop and allows arrows and Home/End to inspect the available hours", () => {
  render(<AnalyticsChartBars points={points} />);
  const bars = within(screen.getByRole("group")).getAllByRole("button");
  expect(bars.map((bar) => bar.tabIndex)).toEqual([0, -1, -1]);
  fireEvent.keyDown(bars[0]!, { key: "ArrowRight" });
  expect(document.activeElement).toBe(bars[1]);
  expect(within(screen.getByRole("status")).getByText("0 pageviews")).toBeTruthy();
  fireEvent.keyDown(bars[1]!, { key: "End" });
  expect(within(screen.getByRole("status")).getByText("Partially measured hour")).toBeTruthy();
  fireEvent.keyDown(bars[2]!, { key: "Home" });
  expect(within(screen.getByRole("status")).getByText("No hourly data")).toBeTruthy();
});

it("connects the interaction to the actual daily report and labels server requests", () => {
  render(<WebAnalyticsReport server report={{
    from: "2026-12-19", to: "2026-12-20", totalPageviews: 11,
    days: [{ date: "2026-12-19", pageviews: 11 }, { date: "2026-12-20", pageviews: 0 }],
    routes: [],
  }} />);
  fireEvent.click(screen.getByRole("button", { name: /11 document requests/ }), { detail: 1 });
  expect(within(screen.getByRole("status")).getByText("Dec 19 UTC")).toBeTruthy();
  expect(within(screen.getByRole("status")).getByText("11 document requests")).toBeTruthy();
});
