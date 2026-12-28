import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorsClientListSection } from "@/app/components/dashboard/ErrorsClientListSection";
import { DEFAULT_DASHBOARD_TIME_RANGE } from "@/lib/time-range";

const mockUseAnalyticsList = vi.fn();

vi.mock("@/lib/use-analytics-list", () => ({
  useAnalyticsList: (...args: unknown[]) => mockUseAnalyticsList(...args),
}));

vi.mock("@/app/components/dashboard/ErrorsListToolbar", () => ({
  ErrorsListToolbar: () => <div data-testid="errors-toolbar" />,
}));

vi.mock("@/app/components/dashboard/IssueList", () => ({
  IssuesTable: () => <div data-testid="issues-table" />,
}));

vi.mock("@/app/components/ui/Pagination", () => ({
  Pagination: () => null,
}));

const defaultTimeRange = {
  key: DEFAULT_DASHBOARD_TIME_RANGE,
  label: "Last 30 days",
  from: new Date("2026-11-28T00:00:00.000Z"),
  to: new Date("2026-12-28T00:00:00.000Z"),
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
    <ErrorsClientListSection
      path="/dashboard/errors"
      urlParams={urlParams}
      initialListParams={{ page: "1", pageSize: "25" }}
      initialData={{ items: [], total: 0, page: 1, pageSize: 25 }}
      timeRange={defaultTimeRange}
      fromParam=""
      toParam=""
      trendTimeRange={defaultTimeRange}
      trendFromParam=""
      trendToParam=""
      appFilter=""
      pageSize="25"
      defaultPageSize={25}
      q=""
      environment=""
      platform=""
      release=""
      status="all"
      sort="last_seen"
      order="desc"
      environments={[]}
      platforms={[]}
      releases={[]}
      {...overrides}
    />
  );
}

describe("ErrorsClientListSection empty and error states", () => {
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
      `/dashboard/errors?range=${DEFAULT_DASHBOARD_TIME_RANGE}`
    );
    expect(clearLink.closest('[role="status"]')).toBeNull();
    expect(screen.queryByRole("link", { name: "SDK docs" })).toBeNull();
  });

  it("preserves range=custom and from/to when clearing non-date filters", () => {
    renderSection({
      appFilter: "api",
      q: "timeout",
      fromParam: "2026-12-01",
      toParam: "2026-12-07",
      urlParams: {
        range: "custom",
        from: "2026-12-01",
        to: "2026-12-07",
        app: "api",
        q: "timeout",
      },
    });

    expect(
      screen.getByRole("heading", { level: 2, name: "No matching errors" })
    ).toBeTruthy();
    expect(
      screen.getByText(
        'No error groups for "api" match the current filters. Try another date range or clear filters.'
      )
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Clear filters" }).getAttribute("href")
    ).toBe("/dashboard/errors?range=custom&from=2026-12-01&to=2026-12-07");
  });

  it("keeps API errors distinct from empty states", () => {
    renderSection({ error: new Error("API error 500: boom") });

    expect(screen.getByText(/API error 500: boom/)).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: "No errors recorded yet" })
    ).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "No matching errors" })
    ).toBeNull();
    expect(screen.queryByRole("link", { name: "SDK docs" })).toBeNull();
  });
});
