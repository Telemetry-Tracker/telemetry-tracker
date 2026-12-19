import { z } from "zod";
import { shiftUtcDays, utcDay, utcDayString } from "./web-analytics-config.js";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ESTIMATE = 1_000_000_000;
export const DAILY_UNIQUE_RETENTION_DAYS = 90;

export const dailyUniqueFinalizedInput = z.object({
  day: z.string().regex(DAY),
  estimate: z.number().int().min(0).max(MAX_ESTIMATE).nullable(),
  completeness: z.enum(["complete", "incomplete"]),
}).strict();

type StoredStatus = "available" | "incomplete";
export type DailyUniqueStatus = StoredStatus | "no_data";

export function parseDailyUniqueFinalized(payload: unknown, now: Date):
  { day: Date; estimate: number | null; status: StoredStatus } | null {
  const parsed = dailyUniqueFinalizedInput.safeParse(payload);
  if (!parsed.success) return null;
  const { day, estimate, completeness } = parsed.data;
  const yesterday = shiftUtcDays(utcDay(now), -1);
  if (day !== utcDayString(yesterday)) return null;
  if (completeness === "incomplete") {
    return estimate === null ? { day: yesterday, estimate: null, status: "incomplete" } : null;
  }
  return estimate === null ? null : { day: yesterday, estimate, status: "available" };
}

export const oldestDailyUniqueDay = (now: Date) => shiftUtcDays(utcDay(now), -DAILY_UNIQUE_RETENTION_DAYS);
function parseDay(raw: string): Date | null {
  const day = new Date(`${raw}T00:00:00Z`);
  return Number.isFinite(day.getTime()) && utcDayString(day) === raw ? day : null;
}
const rangeInput = z.object({ from: z.string().regex(DAY), to: z.string().regex(DAY) }).strict();
export function parseDailyUniqueReportRange(query: unknown, now: Date) {
  const parsed = rangeInput.safeParse(query);
  if (!parsed.success) return null;
  const from = parseDay(parsed.data.from), to = parseDay(parsed.data.to);
  return from && to && from <= to && from >= oldestDailyUniqueDay(now) && to < utcDay(now) ? { from, to } : null;
}
