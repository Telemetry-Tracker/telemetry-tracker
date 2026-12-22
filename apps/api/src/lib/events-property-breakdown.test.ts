import { describe, expect, it } from "vitest";
import { eventPropertyBreakdownQuery, parseEventPropertyKey } from "./events-property-breakdown.js";

describe("property breakdown query", () => {
  it("binds the exact JSON key separately from the project and selected filters", () => {
    const key = "a.b/'č'";
    expect(parseEventPropertyKey(key)).toBe(key);
    const query = eventPropertyBreakdownQuery({ projectId: "scope", appId: "app" }, key);
    expect(query.sql).not.toContain(key);
    expect(query.values).toEqual([key, "scope", "app", 50_001, 256, 25, 50_000]);
  });

  it("rejects ambiguous repeated query keys, blank, control and oversized keys", () => {
    for (const key of [[], ["one", "two"], "   ", "a\0b", "č".repeat(129)]) {
      expect(parseEventPropertyKey(key)).toBeNull();
    }
  });
});
