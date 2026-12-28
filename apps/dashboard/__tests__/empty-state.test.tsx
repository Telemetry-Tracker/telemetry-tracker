import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AlertTriangle } from "lucide-react";
import {
  EmptyState,
  EMPTY_STATE_SETUP_ACTIONS,
} from "@/app/components/EmptyState";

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
      screen.getByRole("heading", { name: "No errors recorded yet" })
    ).toBeTruthy();
    expect(
      screen.getByText("Connect an app and send telemetry with an SDK.")
    ).toBeTruthy();
  });

  it("renders decorative icon container and CTA links when provided", () => {
    render(
      <EmptyState
        icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />}
        title="No errors recorded yet"
        message="Works with both self-hosted and hosted cloud setups."
        actions={EMPTY_STATE_SETUP_ACTIONS}
      />
    );

    const sdkLink = screen.getByRole("link", { name: "SDK docs" });
    const keysLink = screen.getByRole("link", { name: "API keys" });
    const hostedLink = screen.getByRole("link", { name: "Hosted cloud setup" });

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
