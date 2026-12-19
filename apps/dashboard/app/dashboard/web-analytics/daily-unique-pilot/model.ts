import { z } from "zod";
import type { AnalyticsWindow, WebAnalyticsRange } from "../model";

export const DAILY_UNIQUE_TITLE = "Consented daily-visitor test";
export const DAILY_UNIQUE_PILOT_PATH = "/dashboard/web-analytics/daily-unique-pilot";
const DAY = 86_400_000;
const isoDay = (instant: number) => new Date(instant).toISOString().slice(0, 10);
const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const ms = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(ms) && isoDay(ms) === value;
});
const statusSchema = z.enum(["available", "incomplete", "no_data"]);
const entrySchema = z.object({
  day: daySchema,
  status: statusSchema,
  estimate: z.number().int().safe().nonnegative().nullable(),
}).superRefine(({ status, estimate }, ctx) => {
  if ((status === "available") !== (estimate !== null)) ctx.addIssue({ code: "custom", path: ["estimate"], message: "Only an available estimate can disclose a value." });
});
export const dailyUniqueReportSchema = z.object({
  collectionMode: z.literal("owner-consented-pilot"),
  from: daySchema,
  to: daySchema,
  days: z.array(entrySchema).max(90),
}).superRefine(({ from, to, days }, ctx) => {
  if (from > to || new Set(days.map((day) => day.day)).size !== days.length || days.some((day) => day.day < from || day.day > to)) {
    ctx.addIssue({ code: "custom", path: ["days"], message: "Unexpected finalized UTC days." });
  }
});
// Older servers have no authoritative readiness information. Keep that status distinct from active collection.
export const dailyUniqueSettingsSchema = z.object({
  available: z.boolean(),
  enabled: z.boolean(),
  canManageSettings: z.literal(false),
  collectionMode: z.literal("owner-consented-pilot"),
  active: z.boolean().optional(),
  readiness: z.enum(["ready", "pending", "unapproved"]).optional(),
  firstEligibleDay: daySchema.nullable().optional(),
});
export type DailyUniqueSettings = z.infer<typeof dailyUniqueSettingsSchema>;
export type DailyUniqueReport = z.infer<typeof dailyUniqueReportSchema>;
export type DailyUniqueDay = z.infer<typeof entrySchema>;

export function dailyUniqueIsActive(settings: DailyUniqueSettings) {
  return settings.enabled && settings.active === true && settings.available && settings.readiness === "ready";
}

export function dailyUniqueCollectionStatus(settings: DailyUniqueSettings) {
  if (dailyUniqueIsActive(settings)) return "on";
  if (settings.readiness === "unapproved" || !settings.enabled || settings.readiness === "pending") return "off";
  if (settings.active === false && settings.readiness === "ready" && settings.available && settings.firstEligibleDay) return "scheduled";
  return "not confirmed";
}

export function dailyUniqueReadinessCopy(settings: DailyUniqueSettings) {
  if (settings.readiness === "unapproved") return "The test is off.";
  if (settings.readiness === "pending") return "Waiting for the hosting connection to confirm it is ready.";
  if (settings.readiness === "ready" && settings.available && !settings.enabled) return "The hosting connection is ready. Collection is still off.";
  return "Readiness has not been confirmed.";
}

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
  incomplete: "Incomplete day",
  no_data: "No data",
};
