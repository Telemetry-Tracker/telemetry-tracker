import { z } from "zod";

export const HOURLY_PERIOD = "24h";
const HOUR_MS = 3_600_000;
const hourlyTimestamp = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:00:00Z$/);
const count = z.number().int().nonnegative().safe().nullable();

export const hourlyReportSchema = z.object({
  enabled: z.boolean(),
  from: hourlyTimestamp,
  toExclusive: hourlyTimestamp,
  availableFrom: hourlyTimestamp.nullable(),
  observedHours: z.number().int().min(0).max(24),
  points: z.array(z.object({ hour: hourlyTimestamp, count, partial: z.boolean().optional() })).length(24),
  total: count,
}).superRefine((report, ctx) => {
  const start = Date.parse(report.from);
  const end = Date.parse(report.toExclusive);
  const canonicalHour = (raw: string) => {
    const time = Date.parse(raw);
    return Number.isFinite(time) && new Date(time).toISOString() === raw.replace(/Z$/, ".000Z");
  };
  if (!canonicalHour(report.from) || !canonicalHour(report.toExclusive) || end - start !== 24 * HOUR_MS ||
    report.points.some((point, index) => !canonicalHour(point.hour) || Date.parse(point.hour) !== start + index * HOUR_MS)) {
    ctx.addIssue({ code: "custom", message: "Invalid hourly window" });
  }
  const known = report.points.flatMap(point => point.count === null ? [] : [point.count]);
  if ((report.availableFrom !== null && !canonicalHour(report.availableFrom)) ||
    (report.availableFrom === null && report.points.some(point => point.count !== null && point.partial !== true)) ||
    report.points.some(point => point.partial !== undefined && point.partial !== isPartialHourlyPoint(point, report.availableFrom))) {
    ctx.addIssue({ code: "custom", message: "Invalid hourly availability" });
  }
  if (known.length !== report.observedHours || (!report.enabled && known.length) ||
    (known.length ? known.reduce((sum, value) => sum + value, 0) : null) !== report.total) {
    ctx.addIssue({ code: "custom", message: "Invalid hourly total" });
  }
});
export type HourlyReport = z.infer<typeof hourlyReportSchema>;

/** Completed buckets with data before full coverage are partial, never missing or full. */
export function isPartialHourlyPoint(point: HourlyReport["points"][number], availableFrom: HourlyReport["availableFrom"]) {
  return point.count !== null && (availableFrom === null ? point.partial === true : Date.parse(point.hour) < Date.parse(availableFrom));
}

export function countPartialHours(report: HourlyReport) {
  return report.points.filter(point => isPartialHourlyPoint(point, report.availableFrom)).length;
}
