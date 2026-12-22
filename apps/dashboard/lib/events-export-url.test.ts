import { describe, expect, it } from "vitest";
import { eventsExportHref } from "./events-export-url";

describe("event export link", () => {
  it("keeps live filters only, without grouped page or grouped ordering", () => {
    const url = new URL(eventsExportHref({
      app: "demo & café", environment: "qa", from: "2026-12-01", to: "2026-12-01",
      name: "test", propertiesContains: "x", page: "3", pageSize: "2", view: "grouped",
      order: "desc", metricsUntil: "ignored", compare: "previous", projectId: "other",
    }, "csv"), "http://localhost");
    expect(url.pathname).toBe("/api/events/export");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      format: "csv", app: "demo & café", environment: "qa", from: "2026-12-01",
      to: "2026-12-01", name: "test", propertiesContains: "x",
    });
  });
});
