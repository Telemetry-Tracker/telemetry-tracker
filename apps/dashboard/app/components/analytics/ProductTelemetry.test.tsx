import { cleanup, render } from "@testing-library/react";
import { shutdown, trackError, trackEvent } from "@telemetry-tracker/next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProductTelemetry } from "./ProductTelemetry";

const { path } = vi.hoisted(() => ({ path: { current: "/dashboard" } }));

vi.mock("next/navigation", () => ({ usePathname: () => path.current }));

vi.mock("@/lib/product-telemetry", () => ({
  getProductTelemetryConfig: () => ({
    ingestUrl: "https://api.example.com",
    apiKey: "k",
    app: "dashboard",
    batchInterval: 0,
    webVitals: false,
  }),
  shouldTrackProductTelemetry: (pathname: string) => pathname.startsWith("/dashboard"),
}));

const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  shutdown();
  vi.unstubAllGlobals();
});

describe("ProductTelemetry", () => {
  it("tracks /dashboard and stops on other pages", () => {
    path.current = "/dashboard";
    const { rerender } = render(<ProductTelemetry />);
    trackEvent("on dashboard");
    expect(fetchMock).toHaveBeenCalled();

    path.current = "/docs";
    rerender(<ProductTelemetry />);
    fetchMock.mockClear();
    trackEvent("on docs");
    trackError(new Error("on docs"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("starts again when the user comes back to /dashboard", () => {
    path.current = "/docs";
    const { rerender } = render(<ProductTelemetry />);
    expect(fetchMock).not.toHaveBeenCalled();

    path.current = "/dashboard";
    rerender(<ProductTelemetry />);
    expect(fetchMock).toHaveBeenCalled();
  });
});
