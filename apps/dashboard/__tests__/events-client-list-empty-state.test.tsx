import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EventsClientListSection } from "@/app/components/dashboard/EventsClientListSection";
import {
  DEFAULT_DASHBOARD_TIME_RANGE,
  type ParsedTimeRange,
} from "@/lib/time-range";

const mockUseAnalyticsList = vi.fn();

vi.mock("@/lib/use-analytics-list", () => ({
  useAnalyticsList: (...args: unknown[]) => mockUseAnalyticsList(...args),
}));

vi.mock("@/app/components/dashboard/EventsListToolbar", () => ({
  EventsListToolbar: () => <div data-testid="events-toolbar" />,
}));

vi.mock("@/app/components/dashboard/EventsTable", () => ({
  EventsTable: () => <div data-testid="events-table" />,
}));

vi.mock("@/app/components/ui/Pagination", () => ({
  Pagination: () => null,
}));

const defaultTimeRange: ParsedTimeRange = {
  key: DEFAULT_DASHBOARD_TIME_RANGE,
  label: "24 hours",
  shortLabel: "24H",
  gte: new Date("2026-12-27T00:00:00.000Z"),
  lte: new Date("2026-12-28T00:00:00.000Z"),
  durationMs: 24 * 60 * 60 * 1000,
  bucket: "hour",
  bucketSeconds: 3600,
};

function renderSection(overrides: Record<string, unknown> = {}) {
  const urlParams = (overrides.urlParams as Record<string, string>) ?? {
    range: DEFAULT_DASHBOARD_TIME_RANGE,
  };
  const error = (overrides.error as Error | null) ?? null;

  mockUseAnalyticsList.mockReturnValue({
    data: { items: [], total: 0, page: 1, pageSize: 25 },
    error,
    isValidating: false,
    listParams: { page: "1", pageSize: "25" },
    liveUrlParams: urlParams,
    patchListQuery: vi.fn(),
  });

  return render(
    <EventsClientListSection
      path="/dashboard/events"
      urlParams={urlParams}
      initialListParams={{ page: "1", pageSize: "25" }}
      initialData={{ items: [], total: 0, page: 1, pageSize: 25 }}
      timeRange={defaultTimeRange}
      fromParam=""
      toParam=""
      appFilter=""
      pageSize="25"
      defaultPageSize={25}
      name=""
      environment=""
      platform=""
      release=""
      propertiesContains=""
      q=""
      sort="count"
      order="desc"
      environments={[]}
      platforms={[]}
      releases={[]}
      {...overrides}
    />
  );
}

describe("EventsClientListSection empty and error states", () => {
  afterEach(() => {
    cleanup();
    mockUseAnalyticsList.mockReset();
  });

  it("shows first-run setup copy and CTA links outside role=status when unfiltered", () => {
    renderSection();

    const sdkLink = screen.getByRole("link", { name: "SDK docs" });
    expect(sdkLink.getAttribute("href")).toBe("/docs/sdk");
    expect(sdkLink.closest('[role="status"]')).toBeNull();
    expect(
      screen.getByRole("link", { name: "API keys" }).getAttribute("href")
    ).toBe("/dashboard/settings/keys");
    expect(
      screen
        .getByRole("link", { name: "Hosted cloud setup" })
        .getAttribute("href")
    ).toBe("/docs/hosted-cloud");
    expect(screen.queryByRole("link", { name: "Clear filters" })).toBeNull();
  });

  it("treats a non-default preset range alone as filtered empty and resets to default range", () => {
    renderSection({ urlParams: { range: "1h" } });

    const clearLink = screen.getByRole("link", { name: "Clear filters" });
    expect(
      screen.getByRole("heading", { level: 2, name: "No matching events" })
    ).toBeTruthy();
    expect(clearLink.getAttribute("href")).toBe(
      `/dashboard/events?range=${DEFAULT_DASHBOARD_TIME_RANGE}`
    );
    expect(clearLink.closest('[role="status"]')).toBeNull();
    expect(screen.queryByRole("link", { name: "SDK docs" })).toBeNull();
  });

  it("treats a custom relative range alone as filtered empty and resets to default range", () => {
    renderSection({ urlParams: { range: "6h" } });

    expect(
      screen.getByRole("heading", { level: 2, name: "No matching events" })
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Clear filters" }).getAttribute("href")
    ).toBe(`/dashboard/events?range=${DEFAULT_DASHBOARD_TIME_RANGE}`);
    expect(screen.queryByRole("link", { name: "SDK docs" })).toBeNull();
  });

  it("preserves a non-default preset range when clearing non-date filters", () => {
    renderSection({
      name: "signup",
      urlParams: { range: "7d", name: "signup" },
    });

    expect(
      screen.getByRole("link", { name: "Clear filters" }).getAttribute("href")
    ).toBe("/dashboard/events?range=7d");
  });

  it("treats a custom date-only range as filtered empty and resets to default range", () => {
    renderSection({
      fromParam: "2026-12-01",
      toParam: "2026-12-07",
      urlParams: {
        range: "custom",
        from: "2026-12-01",
        to: "2026-12-07",
      },
    });

    const clearLink = screen.getByRole("link", { name: "Clear filters" });
    expect(clearLink.getAttribute("href")).toBe(
      `/dashboard/events?range=${DEFAULT_DASHBOARD_TIME_RANGE}`
    );
    expect(clearLink.closest('[role="status"]')).toBeNull();
    expect(screen.queryByRole("link", { name: "SDK docs" })).toBeNull();
  });

  it("preserves range=custom and from/to when clearing non-date filters", () => {
    renderSection({
      appFilter: "api",
      name: "signup",
      fromParam: "2026-12-01",
      toParam: "2026-12-07",
      urlParams: {
        range: "custom",
        from: "2026-12-01",
        to: "2026-12-07",
        app: "api",
        name: "signup",
      },
    });

    expect(
      screen.getByRole("heading", { level: 2, name: "No matching events" })
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Clear filters" }).getAttribute("href")
    ).toBe("/dashboard/events?range=custom&from=2026-12-01&to=2026-12-07");
  });

  it("keeps API errors distinct from empty states", () => {
    renderSection({ error: new Error("API error 500: events boom") });

    expect(screen.getByText(/API error 500: events boom/)).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: "No events recorded yet" })
    ).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "No matching events" })
    ).toBeNull();
    expect(screen.queryByRole("link", { name: "SDK docs" })).toBeNull();
  });
});
