import { expect, it } from "vitest";
import { eventOccurrenceQuery, occurrencePage, parseOccurrenceCursor } from "./events-occurrences.js";

it("builds a cursor from the last returned row, not the lookahead", () => {
  const at = new Date("2026-12-01T10:00:00.001Z");
  const { items, next } = occurrencePage(Array.from({ length: 51 }, (_, n) => ({ id: String(n), created_at: at })));
  expect(items).toHaveLength(50);
  expect(parseOccurrenceCursor(next)).toEqual({ at: at.toISOString(), id: "49" });
  expect(parseOccurrenceCursor("bad")).toBeNull();
  expect(occurrencePage(items).next).toBeNull();
  const query = eventOccurrenceQuery({ projectId: "scope", name: "event" }, parseOccurrenceCursor(next));
  expect(query.sql).toContain("(created_at, id) <");
  expect(query.sql).not.toContain("OFFSET");
  expect(query.values).toEqual(["scope", "event", at.toISOString(), "49", 51]);
});
