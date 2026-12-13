import { describe, expect, it, beforeEach, vi } from "vitest";
import { consumeIngestRps, resetIngestRpsBucketsForTests } from "./ingest-project-rps.js";

describe("consumeIngestRps", () => {
  beforeEach(() => {
    resetIngestRpsBucketsForTests();
  });

  it("allows burst up to maxRps then rejects", () => {
    const id = "project-1";
    expect(consumeIngestRps(id, 2)).toBe(true);
    expect(consumeIngestRps(id, 2)).toBe(true);
    expect(consumeIngestRps(id, 2)).toBe(false);
  });

  it("expires inactive buckets without resetting active project limits", () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
    try {
      expect(consumeIngestRps("old", 2)).toBe(true);
      expect(consumeIngestRps("old", 2)).toBe(true);
      clock.mockReturnValue(60_999);
      expect(consumeIngestRps("active", 2)).toBe(true);
      expect(consumeIngestRps("active", 2)).toBe(true);
      clock.mockReturnValue(61_000);
      expect(consumeIngestRps("unrelated", 2)).toBe(true);
      expect(consumeIngestRps("active", 2)).toBe(false);
      expect(consumeIngestRps("old", 2)).toBe(true);
      expect(consumeIngestRps("old", 2)).toBe(true);
      expect(consumeIngestRps("old", 2)).toBe(false);
    } finally {
      clock.mockRestore();
    }
  });

  it("ignores invalid maxRps", () => {
    expect(consumeIngestRps("p2", 0)).toBe(true);
    expect(consumeIngestRps("p2", -1)).toBe(true);
  });
});
