import { describe, expect, it } from "vitest";
import { formatAbsoluteTime } from "./format-time";

describe("formatAbsoluteTime", () => {
  it("preserves local formatting across dates and falls back for invalid values", () => {
    for (const iso of ["2026-03-29T00:30:00Z", "2026-03-29T01:30:00Z", "2026-10-25T01:30:00Z"]) {
      expect(formatAbsoluteTime(iso)).toBe(new Date(iso).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }));
    }
    expect(formatAbsoluteTime("unavailable")).toBe("unavailable");
  });
});
