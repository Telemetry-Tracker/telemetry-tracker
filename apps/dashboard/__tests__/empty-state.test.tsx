import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AlertTriangle } from "lucide-react";
import {
  EmptyState,
  EMPTY_STATE_SETUP_ACTIONS,
} from "@/app/components/EmptyState";
import {
  buildClearFiltersHref,
  hasActiveDateRangeFilter,
} from "@/lib/list-filters-url";
import { DEFAULT_DASHBOARD_TIME_RANGE } from "@/lib/time-range";

describe("EmptyState", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders title as an accessible heading and message inside role=status", () => {
    render(
      <EmptyState
        title="No errors recorded yet"
        message="Connect an app and send telemetry with an SDK."
      />
    );

    expect(screen.getByRole("status")).toBeTruthy();
    expect(
      screen.getByRole("heading", { level: 3, name: "No errors recorded yet" })
    ).toBeTruthy();
    expect(
      screen.getByText("Connect an app and send telemetry with an SDK.")
    ).toBeTruthy();
  });

  it("supports configurable heading level to preserve outline hierarchy", () => {
    const { rerender } = render(
      <EmptyState
        headingAs="h2"
        title="No matching errors"
        message="Try another date range."
      />
    );

    expect(
      screen.getByRole("heading", { level: 2, name: "No matching errors" })
    ).toBeTruthy();

    rerender(
      <EmptyState
        headingAs="p"
        title="No matching errors"
        message="Try another date range."
      />
    );
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByText("No matching errors")).toBeTruthy();
  });

  it("renders decorative icon container and CTA links outside role=status", () => {
    render(
      <EmptyState
        icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />}
        title="No errors recorded yet"
        message="Works with both self-hosted and hosted cloud setups."
        actions={EMPTY_STATE_SETUP_ACTIONS}
      />
    );

    const status = screen.getByRole("status");
    const sdkLink = screen.getByRole("link", { name: "SDK docs" });
    const keysLink = screen.getByRole("link", { name: "API keys" });
    const hostedLink = screen.getByRole("link", { name: "Hosted cloud setup" });

    expect(status.contains(sdkLink)).toBe(false);
    expect(status.contains(keysLink)).toBe(false);
    expect(status.contains(hostedLink)).toBe(false);
    expect(sdkLink.getAttribute("href")).toBe("/docs/sdk");
    expect(keysLink.getAttribute("href")).toBe("/dashboard/settings/keys");
    expect(hostedLink.getAttribute("href")).toBe("/docs/hosted-cloud");
  });

  it("omits heading and action row when not provided", () => {
    render(<EmptyState message="Nothing to show." />);

    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("Nothing to show.")).toBeTruthy();
  });
});

describe("hasActiveDateRangeFilter", () => {
  it("treats empty, default preset, whitespace, bare custom, open-ended, and invalid tokens as inactive", () => {
    expect(hasActiveDateRangeFilter({})).toBe(false);
    expect(hasActiveDateRangeFilter({ range: DEFAULT_DASHBOARD_TIME_RANGE })).toBe(
      false
    );
    expect(hasActiveDateRangeFilter({ range: " 24H " })).toBe(false);
    expect(hasActiveDateRangeFilter({ range: "   ", from: " ", to: "" })).toBe(
      false
    );
    expect(hasActiveDateRangeFilter({ range: "custom" })).toBe(false);
    expect(
      hasActiveDateRangeFilter({ range: "custom", from: "   ", to: " " })
    ).toBe(false);
    expect(hasActiveDateRangeFilter({ range: "none" })).toBe(false);
    expect(hasActiveDateRangeFilter({ range: "all" })).toBe(false);
    expect(hasActiveDateRangeFilter({ range: "bogus" })).toBe(false);
    expect(hasActiveDateRangeFilter({ range: "0h" })).toBe(false);
    expect(hasActiveDateRangeFilter({ range: "999w" })).toBe(false);
  });

  it("detects non-default presets, custom relative tokens, and explicit from/to dates", () => {
    expect(hasActiveDateRangeFilter({ range: "1h" })).toBe(true);
    expect(hasActiveDateRangeFilter({ range: "7d" })).toBe(true);
    expect(hasActiveDateRangeFilter({ range: "14d" })).toBe(true);
    expect(hasActiveDateRangeFilter({ range: "30d" })).toBe(true);
    expect(hasActiveDateRangeFilter({ range: "90d" })).toBe(true);
    expect(hasActiveDateRangeFilter({ range: "6h" })).toBe(true);
    expect(hasActiveDateRangeFilter({ range: "2w" })).toBe(true);
    expect(hasActiveDateRangeFilter({ range: "3m" })).toBe(true);
    expect(hasActiveDateRangeFilter({ range: "6H" })).toBe(true);
    expect(
      hasActiveDateRangeFilter({ from: "2026-12-01", to: "2026-12-07" })
    ).toBe(true);
    expect(
      hasActiveDateRangeFilter({
        range: "custom",
        from: "2026-12-01",
      })
    ).toBe(true);
    expect(hasActiveDateRangeFilter({ to: "2026-12-07" })).toBe(true);
  });
});

describe("buildClearFiltersHref", () => {
  it("preserves explicit range while stripping other filters", () => {
    expect(
      buildClearFiltersHref("/dashboard/errors", {
        range: "7d",
        app: "web",
        q: "timeout",
        page: "3",
      })
    ).toBe("/dashboard/errors?range=7d");
  });

  it("preserves custom from/to when clearing other filters", () => {
    expect(
      buildClearFiltersHref("/dashboard/events", {
        from: "2026-12-01",
        to: "2026-12-07",
        name: "signup",
      })
    ).toBe("/dashboard/events?from=2026-12-01&to=2026-12-07");
  });

  it("preserves range=custom together with from/to when clearing other filters", () => {
    expect(
      buildClearFiltersHref("/dashboard/events", {
        range: "custom",
        from: "2026-12-01",
        to: "2026-12-07",
        app: "api",
      })
    ).toBe("/dashboard/events?range=custom&from=2026-12-01&to=2026-12-07");
  });

  it("resets custom date range to default range when requested", () => {
    expect(
      buildClearFiltersHref(
        "/dashboard/sessions",
        { from: "2026-12-01", to: "2026-12-07" },
        { resetDateRange: true }
      )
    ).toBe(`/dashboard/sessions?range=${DEFAULT_DASHBOARD_TIME_RANGE}`);
  });

  it("falls back to default range so list pages do not redirect", () => {
    expect(buildClearFiltersHref("/dashboard/errors", { q: "boom" })).toBe(
      `/dashboard/errors?range=${DEFAULT_DASHBOARD_TIME_RANGE}`
    );
  });

  it("ignores whitespace-only params and bare range=custom", () => {
    expect(
      buildClearFiltersHref("/dashboard/errors", { from: "   ", to: " " })
    ).toBe(`/dashboard/errors?range=${DEFAULT_DASHBOARD_TIME_RANGE}`);
    expect(
      buildClearFiltersHref("/dashboard/errors", {
        range: "custom",
        q: "boom",
      })
    ).toBe(`/dashboard/errors?range=${DEFAULT_DASHBOARD_TIME_RANGE}`);
    expect(
      buildClearFiltersHref("/dashboard/errors", {
        range: "custom",
        from: "   ",
        to: " ",
      })
    ).toBe(`/dashboard/errors?range=${DEFAULT_DASHBOARD_TIME_RANGE}`);
  });
});
