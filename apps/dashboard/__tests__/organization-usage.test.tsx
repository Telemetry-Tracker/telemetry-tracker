import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { UsageBar } from "@/app/components/dashboard/settings/settings-ui";
import { OrganizationUsageCard } from "@/app/dashboard/settings/organization/OrganizationUsageCard";

afterEach(() => {
  cleanup();
});

describe("OrganizationUsageCard", () => {
  it("shows plan tier and usage percent", () => {
    render(
      <OrganizationUsageCard
        usage={{
          planTier: "FREE",
          monthlyIngestUsed: 50_000,
          monthlyIngestLimit: 250_000,
          percentUsed: 20,
          quotaExceeded: false,
          nearQuota: false,
          retentionDays: 14,
        }}
      />
    );
    expect(screen.getByText(/FREE/)).toBeTruthy();
    expect(screen.getByText("20.0%")).toBeTruthy();
    expect(screen.getByText(/14 days/)).toBeTruthy();
  });

  it("exposes progressbar semantics and monthly ingest accessible name", () => {
    render(
      <OrganizationUsageCard
        usage={{
          planTier: "FREE",
          monthlyIngestUsed: 50_000,
          monthlyIngestLimit: 250_000,
          percentUsed: 20,
          quotaExceeded: false,
          nearQuota: false,
          retentionDays: 14,
        }}
      />
    );

    const bar = screen.getByRole("progressbar", { name: "Monthly ingest usage" });
    expect(bar.getAttribute("aria-valuemin")).toBe("0");
    expect(bar.getAttribute("aria-valuemax")).toBe("250000");
    expect(bar.getAttribute("aria-valuenow")).toBe("50000");
    expect(bar.getAttribute("aria-valuetext")).toBeNull();
  });

  it("clamps aria-valuenow within [0, max] when over quota or zero limit", () => {
    const { rerender } = render(
      <OrganizationUsageCard
        usage={{
          planTier: "FREE",
          monthlyIngestUsed: 300_000,
          monthlyIngestLimit: 250_000,
          percentUsed: 100,
          quotaExceeded: true,
          nearQuota: true,
          retentionDays: 14,
        }}
      />
    );

    const overBar = screen.getByRole("progressbar", { name: "Monthly ingest usage" });
    expect(overBar.getAttribute("aria-valuemax")).toBe("250000");
    expect(overBar.getAttribute("aria-valuenow")).toBe("250000");

    rerender(
      <OrganizationUsageCard
        usage={{
          planTier: "FREE",
          monthlyIngestUsed: 0,
          monthlyIngestLimit: 0,
          percentUsed: 0,
          quotaExceeded: false,
          nearQuota: false,
          retentionDays: 14,
        }}
      />
    );

    const zeroBar = screen.getByRole("progressbar", { name: "Monthly ingest usage" });
    expect(zeroBar.getAttribute("aria-valuemin")).toBe("0");
    expect(zeroBar.getAttribute("aria-valuemax")).toBe("0");
    expect(zeroBar.getAttribute("aria-valuenow")).toBe("0");
    expect(zeroBar.getAttribute("aria-valuetext")).toBe("Monthly ingest limit is zero");
    expect(screen.getByText("Monthly ingest limit is zero")).toBeTruthy();
    expect(screen.queryByText("0.0%")).toBeNull();
  });
});

describe("UsageBar", () => {
  it("provides a default accessible name when label prop is omitted", () => {
    render(<UsageBar used={40} total={100} unit="events" />);
    const bar = screen.getByRole("progressbar", { name: "events usage" });
    expect(bar.getAttribute("aria-valuemin")).toBe("0");
    expect(bar.getAttribute("aria-valuemax")).toBe("100");
    expect(bar.getAttribute("aria-valuenow")).toBe("40");
  });

  it("uses default zero-limit text and aria-valuetext when zeroLimitLabel is omitted", () => {
    render(<UsageBar used={0} total={0} unit="events" />);
    const bar = screen.getByRole("progressbar", { name: "events usage" });
    expect(bar.getAttribute("aria-valuetext")).toBe("Limit is zero");
    expect(screen.getByText("Limit is zero")).toBeTruthy();
  });
});
