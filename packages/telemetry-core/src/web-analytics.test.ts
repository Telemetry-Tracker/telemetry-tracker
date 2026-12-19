import { afterEach, describe, expect, it, vi } from "vitest";
import { createWebAnalytics } from "./web-analytics.js";

const projectId = "867d65da-f90d-44be-bddb-4efbce8eef14";
const fixture = { apiOrigin: "https://tt.example", projectId, routeIds: ["home", "guide-ai"] } as const;

afterEach(() => vi.unstubAllGlobals());

describe("standalone web analytics", () => {
  it("uses only the explicitly configured route label and public project UUID with no identifying headers", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetch);
    for (const name of ["location", "document", "navigator", "localStorage", "sessionStorage", "history"]) {
      vi.stubGlobal(name, new Proxy({}, { get: () => { throw new Error("must not read browser state"); } }));
    }
    const sdk = createWebAnalytics({ ...fixture, enabled: () => true });
    expect(fetch).not.toHaveBeenCalled();
    await expect(sdk.recordPageView("guide-ai")).resolves.toBe("accepted");
    expect(fetch).toHaveBeenCalledExactlyOnceWith("https://tt.example/api/v1/web-analytics/collect", {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      keepalive: true,
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify({ projectId, routeId: "guide-ai" }),
    });
  });
  it("fails closed before network for unknown routes, disabled policy, and policy errors", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const enabled = vi.fn(() => false);
    const sdk = createWebAnalytics<string>({ ...fixture, enabled });
    for (const value of ["no-such-route", "/path?secret=value", "https://external.test/#secret", "toString"]) {
      await expect(sdk.recordPageView(value)).resolves.toBe("skipped");
    }
    expect(enabled).not.toHaveBeenCalled();
    await expect(sdk.recordPageView("home")).resolves.toBe("skipped");
    enabled.mockImplementation(() => { throw new Error("policy unavailable"); });
    await expect(sdk.recordPageView("home")).resolves.toBe("skipped");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("re-evaluates the site's policy and never queues or retries", async () => {
    const fetch = vi.fn()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetch);
    let allowed = false;
    const sdk = createWebAnalytics({ ...fixture, enabled: () => allowed });
    await expect(sdk.recordPageView("home")).resolves.toBe("skipped");
    allowed = true;
    await expect(sdk.recordPageView("home")).resolves.toBe("failed");
    await expect(sdk.recordPageView("home")).resolves.toBe("failed");
    await expect(sdk.recordPageView("home")).resolves.toBe("accepted");
    allowed = false;
    await expect(sdk.recordPageView("home")).resolves.toBe("skipped");
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it("requires a UUID, safe origin, accurate policy and sensible fixed route labels", () => {
    for (const apiOrigin of [
      "http://tt.example", "https://user:pass@tt.example", "https://tt.example/foo",
      "https://tt.example/?secret=1", "https://tt.example/#secret=1", "file:///tmp/collector",
    ]) {
      expect(() => createWebAnalytics({ ...fixture, apiOrigin, enabled: () => true })).toThrow();
    }
    for (const routeIds of [[], ["/checkout"], ["?secret"], ["UPPER"], ["a".repeat(65)]]) {
      expect(() => createWebAnalytics({ ...fixture, routeIds, enabled: () => true })).toThrow();
    }
    expect(() => createWebAnalytics({ ...fixture, projectId: "ingest-secret", enabled: () => true })).toThrow();
    expect(() => createWebAnalytics({ ...fixture, enabled: null as never })).toThrow();
    expect(() => createWebAnalytics({ ...fixture, apiOrigin: "http://localhost:3000", enabled: () => true })).not.toThrow();
  });
});
