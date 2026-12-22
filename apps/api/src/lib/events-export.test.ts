import { describe, expect, it } from "vitest";
import { eventExportQuery, parseEventExportRange, serializeEventExport } from "./events-export.js";

describe("raw event export", () => {
  it("uses a single scoped query with no pagination offset and explicit completeness checks", () => {
    const from = new Date("2026-12-01T00:00:00Z");
    const to = new Date("2026-12-01T23:59:59.999Z");
    const query = eventExportQuery({ projectId: "test-project", appId: "web", environment: "qa", gte: from, lte: to });
    expect(query.values).toEqual(["test-project", "web", "qa", from, to, 10_001, 10_000, 5 * 1024 * 1024]);
    expect(query.sql).toContain("project_id = ?");
    expect(query.sql).toContain("ORDER BY created_at DESC, id DESC");
    expect(query.sql).not.toContain("OFFSET");
    expect(query.sql).toContain("ELSE NULL");
  });

  it("does not silently widen an invalid range", () => {
    expect(parseEventExportRange({ range: "invalid" }).ok).toBe(false);
    expect(parseEventExportRange({ from: "invalid" }).ok).toBe(false);
    expect(parseEventExportRange({ range: "all" })).toEqual({ ok: true, range: {} });
    expect(parseEventExportRange({ from: "2026-12-01", to: "2026-12-01" })).toMatchObject({
      ok: true, range: { gte: new Date("2026-12-01T00:00:00Z"), lte: new Date("2026-12-01T23:59:59.999Z") },
    });
  });

  it("preserves structured data in JSON and safely escapes spreadsheet cells in CSV", () => {
    const event = {
      id: "one", name: '=Formula, "quoted"', app: "Ča", platform: null,
      environment: "qa", release: null, user_id: null, session_id: null, anonymous_id: null,
      sdk_version: "1.0", properties: { with: "30%\n\u2605" }, created_at: "2026-12-01T00:00:00",
    };
    expect(JSON.parse(serializeEventExport([event], "json"))).toEqual([event]);
    expect(serializeEventExport([event], "csv")).toContain('"' + "'" + '=Formula, ""quoted"""');
    expect(serializeEventExport([event], "csv")).toContain('"{""with"":""30%\\n\u2605""}"');
    expect(serializeEventExport([], "json")).toBe("[]");
    expect(serializeEventExport([], "csv").split("\r\n")).toHaveLength(2);
  });
});
