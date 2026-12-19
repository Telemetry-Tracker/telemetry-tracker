import { z } from "zod";
import type { AnalyticsWindow, WebAnalyticsRange } from "../model";

export const DAILY_UNIQUE_TITLE = "Estimated daily unique visitors";
// Matches the server-side release floor. Below-floor numbers are never rendered, even in a malformed report.
export const DAILY_UNIQUE_REPORTING_FLOOR = 10;
export const DAILY_UNIQUE_THRESHOLD_EXPLANATION = `Daily estimates below ${DAILY_UNIQUE_REPORTING_FLOOR} are withheld to avoid showing exact values for very small audiences. This is a product rule, not a guarantee of anonymity.`;
const DAY = 86_400_000;
const isoDay = (instant: number) => new Date(instant).toISOString().slice(0, 10);
const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const ms = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(ms) && isoDay(ms) === value;
});
const statusSchema = z.enum(["available", "suppressed", "incomplete", "no_data"]);
const entrySchema = z.object({
  day: daySchema,
  status: statusSchema,
  estimate: z.number().int().safe().min(DAILY_UNIQUE_REPORTING_FLOOR).nullable(),
}).superRefine(({ status, estimate }, ctx) => {
  if ((status === "available") !== (estimate !== null)) ctx.addIssue({ code: "custom", path: ["estimate"], message: "Only an available estimate can disclose a value." });
});
export const dailyUniqueReportSchema = z.object({
  from: daySchema,
  to: daySchema,
  days: z.array(entrySchema).max(90),
}).superRefine(({ from, to, days }, ctx) => {
  if (from > to || new Set(days.map((day) => day.day)).size !== days.length || days.some((day) => day.day < from || day.day > to)) {
    ctx.addIssue({ code: "custom", path: ["days"], message: "Unexpected finalized UTC days." });
  }
});
export const dailyUniqueSettingsSchema = z.object({ available: z.boolean(), enabled: z.boolean(), canManageSettings: z.boolean() });
export const dailyUniqueSettingsInputSchema = z.object({ enabled: z.boolean() }).strict();
export type DailyUniqueSettings = z.infer<typeof dailyUniqueSettingsSchema>;
export type DailyUniqueReport = z.infer<typeof dailyUniqueReportSchema>;
export type DailyUniqueDay = z.infer<typeof entrySchema>;
export type DailyUniqueSaveResult = { ok: true; settings: DailyUniqueSettings } | { ok: false; message: string };

export function finalizedUniqueWindow(range: WebAnalyticsRange, selected?: AnalyticsWindow | null, now = new Date()): AnalyticsWindow | null {
  const today = Date.parse(`${isoDay(now.getTime())}T00:00:00.000Z`);
  if (!selected) return { from: isoDay(today - range * DAY), to: isoDay(today - DAY) };
  const lower = daySchema.safeParse(selected.from);
  const upper = daySchema.safeParse(selected.to);
  if (!lower.success || !upper.success) return null;
  const from = Math.max(Date.parse(lower.data + "T00:00:00.000Z"), today - 90 * DAY);
  const to = Math.min(Date.parse(upper.data + "T00:00:00.000Z"), today - DAY);
  return from <= to ? { from: isoDay(from), to: isoDay(to) } : null;
}

export const uniqueStatusText: Record<Exclude<DailyUniqueDay["status"], "available">, string> = {
  suppressed: `Below ${DAILY_UNIQUE_REPORTING_FLOOR} · estimate withheld`,
  incomplete: "Incomplete day",
  no_data: "No data",
};
