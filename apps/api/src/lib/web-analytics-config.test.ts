import { describe, expect, it } from "vitest";
import {
  createWebAnalyticsLimiter, isExactWebAnalyticsOrigin, isWebAnalyticsCollectorPath,
  oldestWebAnalyticsDay, utcDayString, webAnalyticsCollectInput, webAnalyticsReportRange,
  webAnalyticsSettingsInput,
} from "./web-analytics-config.js";

const now = new Date("2026-03-01T22:17:30Z");
const origin = "https://site.test";
const routes = [{ id: "help-center", label: "Pomoč & članki", category: "Pomoč" }];
const settings = { enabled: true, allowedOrigins: [origin], routes };

describe("web analytics input contract", () => {
  it("accepts canonical HTTPS and development loopback only", () => {
    for (const raw of [origin, "https://site.test:8443", "http://localhost:3000", "http://127.0.0.1:8080", "http://[::1]:8080"]) {
      expect(isExactWebAnalyticsOrigin(raw), raw).toBe(true);
    }
    for (const raw of ["*", "null", "https://*.test", "http://site.test", "https://SITE.test", "https://site.test/", "https://site.test?secret=1", "https://site.test/#a", "https://a@site.test", " https://site.test", "https://site.test:443", "https://site.test/path"]) {
      expect(isExactWebAnalyticsOrigin(raw), raw).toBe(false);
    }
  });

  it("rejects extra fields, duplicate dimensions and URL-shaped labels", () => {
    expect(webAnalyticsSettingsInput.safeParse(settings).success).toBe(true);
    expect(webAnalyticsSettingsInput.safeParse({ enabled: false, allowedOrigins: [], routes: [] }).success).toBe(true);
    for (const bad of [
      { ...settings, allowedOrigins: [] }, { ...settings, routes: [] },
      { ...settings, allowedOrigins: [origin, origin] }, { ...settings, routes: [routes[0], routes[0]] },
      { ...settings, routes: [{ ...routes[0], label: "https://site.test/path" }] },
      { ...settings, routes: [{ ...routes[0], id: "raw/url" }] },
      { ...settings, routes: Array.from({ length: 51 }, (_, n) => ({ ...routes[0], id: `page-${n}` })) },
      { ...settings, allowedOrigins: Array.from({ length: 17 }, (_, n) => `https://${n}.example.test`) },
      { ...settings, referrer: "must not save" },
    ]) expect(webAnalyticsSettingsInput.safeParse(bad).success).toBe(false);
    const body = { projectId: "5b6277ce-401d-4745-a906-28fe4b0d27c1", routeId: "help-center" };
    expect(webAnalyticsCollectInput.safeParse(body).success).toBe(true);
    expect(webAnalyticsCollectInput.safeParse({ ...body, email: "must not save" }).success).toBe(false);
    for (const field of ["/raw/path", "a?q=1", "a#hash", "x".repeat(65)]) {
      expect(webAnalyticsCollectInput.safeParse({ ...body, routeId: field }).success).toBe(false);
    }
  });

  it("limits reports to 90 UTC dates incl. today and validates calendar dates", () => {
    const earliest = oldestWebAnalyticsDay(now);
    expect(utcDayString(earliest)).toBe("2025-12-02");
    const defaults = webAnalyticsReportRange({}, now)!;
    expect(utcDayString(defaults.from)).toBe("2026-01-31");
    expect(utcDayString(defaults.to)).toBe("2026-03-01");
    expect(webAnalyticsReportRange({ from: "2025-12-02", to: "2026-03-01" }, now)).not.toBeNull();
    for (const params of [{ from: "2025-12-01" }, { from: "2025-02-29" }, { to: "2026-03-02" }, { from: ["2026-01-01"] }, { from: "2026-03-01", to: "2026-02-28" }, { route: "x" }]) {
      expect(webAnalyticsReportRange(params, now)).toBeNull();
    }
  });

  it("uses bounded independent windows and recognizes only the exact collector path", () => {
    const limit = createWebAnalyticsLimiter({ globalMax: 3, projectMax: 2 });
    expect([limit.allowGlobal(0), limit.allowGlobal(0), limit.allowGlobal(0), limit.allowGlobal(0)]).toEqual([true, true, true, false]);
    expect([limit.allowProject("a", 0), limit.allowProject("a", 0), limit.allowProject("a", 0), limit.allowProject("b", 0)]).toEqual([true, true, false, true]);
    expect(limit.allowGlobal(60_000)).toBe(true);
    expect(limit.allowProject("a", 60_000)).toBe(true);
    expect(isWebAnalyticsCollectorPath("/api/v1/web-analytics/collect?untrusted")).toBe(true);
    expect(isWebAnalyticsCollectorPath("/api/v1/web-analytics/collect/settings")).toBe(false);
  });
});
