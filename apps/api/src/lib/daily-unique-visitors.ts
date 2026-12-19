import { z } from "zod";
import { shiftUtcDays, utcDay, utcDayString } from "./web-analytics-config.js";

const PROJECT_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MIN_ESTIMATE = 10;
const MAX_ESTIMATE = 1_000_000_000;
export const DAILY_UNIQUE_RETENTION_DAYS = 90;

export function dailyUniqueProjectAllowed(projectId: string, raw = process.env.TT_DAILY_UNIQUE_VISITORS_PROJECT_IDS) {
  if (!raw || raw.length > 295) return false;
  const ids = raw.split(",");
  return ids.length <= 8 && ids.every(id => PROJECT_ID.test(id)) &&
    new Set(ids).size === ids.length && ids.includes(projectId);
}

export const dailyUniqueSettingsInput = z.object({ enabled: z.boolean() }).strict();
export const dailyUniqueFinalizedInput = z.object({
  day: z.string().regex(DAY),
  estimate: z.number().int().min(0).max(MAX_ESTIMATE).nullable(),
  completeness: z.enum(["complete", "incomplete"]),
}).strict();

type StoredStatus = "available" | "suppressed" | "incomplete";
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
  // An upstream producer can send null for a sub-threshold day without transmitting even its count.
  if (estimate === null || estimate < MIN_ESTIMATE) return { day: yesterday, estimate: null, status: "suppressed" };
  return { day: yesterday, estimate, status: "available" };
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
