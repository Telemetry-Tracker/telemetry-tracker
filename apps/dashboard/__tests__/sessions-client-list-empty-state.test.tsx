import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionsClientListSection } from "@/app/components/dashboard/SessionsClientListSection";
import {
  DEFAULT_DASHBOARD_TIME_RANGE,
  type ParsedTimeRange,
} from "@/lib/time-range";

const mockUseAnalyticsList = vi.fn();

vi.mock("@/lib/use-analytics-list", () => ({
  useAnalyticsList: (...args: unknown[]) => mockUseAnalyticsList(...args),
}));

vi.mock("@/app/components/dashboard/SessionsListToolbar", () => ({
  SessionsListToolbar: () => <div data-testid="sessions-toolbar" />,
}));

vi.mock("@/app/components/dashboard/SessionsTable", () => ({
  SessionsTable: () => <div data-testid="sessions-table" />,
}));

vi.mock("@/app/components/dashboard/DeferredSessionsAnalytics", () => ({
  DeferredSessionsAnalytics: () => null,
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
    <SessionsClientListSection
      path="/dashboard/sessions"
      urlParams={urlParams}
      initialListParams={{ page: "1", pageSize: "25" }}
      initialData={{ items: [], total: 0, page: 1, pageSize: 25 }}
      analyticsQueryString=""
      timeRange={defaultTimeRange}
      fromParam=""
      toParam=""
      appFilter=""
      pageSize="25"
      defaultPageSize={25}
      q=""
      environment=""
      release=""
      country=""
      platform=""
      sort="duration"
      order="desc"
      environments={[]}
      releases={[]}
      countries={[]}
      platforms={[]}
      rangeLabel="24 hours"
      {...overrides}
    />
  );
}

describe("SessionsClientListSection empty and error states", () => {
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
    renderSection({
      urlParams: { range: "30d" },
      rangeLabel: "30 days",
    });

    const clearLink = screen.getByRole("link", { name: "Clear filters" });
    expect(
      screen.getByRole("heading", { level: 2, name: "No matching sessions" })
    ).toBeTruthy();
    expect(clearLink.getAttribute("href")).toBe(
      `/dashboard/sessions?range=${DEFAULT_DASHBOARD_TIME_RANGE}`
    );
    expect(clearLink.closest('[role="status"]')).toBeNull();
    expect(screen.queryByRole("link", { name: "SDK docs" })).toBeNull();
  });

  it("treats a custom relative range alone as filtered empty and resets to default range", () => {
    renderSection({
      urlParams: { range: "6h" },
      rangeLabel: "6 hours",
    });

    expect(
      screen.getByRole("heading", { level: 2, name: "No matching sessions" })
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Clear filters" }).getAttribute("href")
    ).toBe(`/dashboard/sessions?range=${DEFAULT_DASHBOARD_TIME_RANGE}`);
    expect(screen.queryByRole("link", { name: "SDK docs" })).toBeNull();
  });

  it("preserves a non-default preset range when clearing non-date filters", () => {
    renderSection({
      country: "US",
      urlParams: { range: "7d", country: "US" },
      rangeLabel: "7 days",
    });

    expect(
      screen.getByRole("link", { name: "Clear filters" }).getAttribute("href")
    ).toBe("/dashboard/sessions?range=7d");
  });

  it("treats a custom date-only range as filtered empty and resets to default range", () => {
    renderSection({
      fromParam: "2026-12-01",
      toParam: "2026-12-07",
      rangeLabel: "2026-12-01 to 2026-12-07",
      urlParams: {
        range: "custom",
        from: "2026-12-01",
        to: "2026-12-07",
      },
    });

    const clearLink = screen.getByRole("link", { name: "Clear filters" });
    expect(clearLink.getAttribute("href")).toBe(
      `/dashboard/sessions?range=${DEFAULT_DASHBOARD_TIME_RANGE}`
    );
    expect(clearLink.closest('[role="status"]')).toBeNull();
    expect(screen.queryByRole("link", { name: "SDK docs" })).toBeNull();
  });

  it("preserves range=custom and from/to when clearing non-date filters", () => {
    renderSection({
      appFilter: "api",
      country: "US",
      fromParam: "2026-12-01",
      toParam: "2026-12-07",
      rangeLabel: "2026-12-01 to 2026-12-07",
      urlParams: {
        range: "custom",
        from: "2026-12-01",
        to: "2026-12-07",
        app: "api",
        country: "US",
      },
    });

    expect(
      screen.getByRole("heading", { level: 2, name: "No matching sessions" })
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Clear filters" }).getAttribute("href")
    ).toBe("/dashboard/sessions?range=custom&from=2026-12-01&to=2026-12-07");
  });

  it("keeps API errors distinct from empty states", () => {
    renderSection({ error: new Error("API error 500: sessions boom") });

    expect(screen.getByText(/API error 500: sessions boom/)).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: "No sessions recorded yet" })
    ).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "No matching sessions" })
    ).toBeNull();
    expect(screen.queryByRole("link", { name: "SDK docs" })).toBeNull();
  });
});
