import { describe, expect, it } from "vitest";
import { sparklinePaths } from "./sparkline-paths";

describe("sparklinePaths", () => {
  it("preserves the no-data treatment for empty, zero and missing counts", () => {
    for (const values of [[], [0, null, 0], [null, Number.NaN, Number.POSITIVE_INFINITY]]) {
      expect(sparklinePaths(values)).toEqual({ line: "", area: "" });
    }
  });

  it("places missing buckets at their original positions without joining gaps", () => {
    expect(sparklinePaths([1, 2, null, 0, 2])).toEqual({
      line: "M0.00,16.00L25.00,2.00 M75.00,30.00L100.00,2.00",
      area: "M0.00,16.00L25.00,2.00L25,30L0,30Z M75.00,30.00L100.00,2.00L100,30L75,30Z",
    });
  });
});
