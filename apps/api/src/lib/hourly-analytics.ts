import { prisma } from "./db.js";

const HOUR_MS = 60 * 60 * 1_000;
const PROJECT_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const UTC_HOUR = /^\d{4}-\d{2}-\d{2}T\d{2}:00:00Z$/;

export function projectEligibleForHourlyAnalytics(
  projectId: string, raw = process.env.TT_HOURLY_ANALYTICS_PROJECT_IDS,
): boolean {
  if (!raw || raw.length > 295) return false;
  const ids = raw.split(",");
  return ids.length <= 8 && ids.every(id => PROJECT_ID.test(id)) &&
    new Set(ids).size === ids.length && ids.includes(projectId);
}

export const utcHour = (date: Date) => new Date(Math.floor(date.getTime() / HOUR_MS) * HOUR_MS);
export const shiftUtcHours = (date: Date, hours: number) => new Date(date.getTime() + hours * HOUR_MS);
export const utcHourString = (date: Date) => date.toISOString().replace(".000Z", "Z");

export function parseServerRequestHour(value: string, day: string, now: Date): Date | null {
  if (!UTC_HOUR.test(value) || !value.startsWith(day + "T")) return null;
  const hour = new Date(value);
  return Number.isFinite(hour.getTime()) && utcHourString(hour) === value && hour <= utcHour(now) ? hour : null;
}

type Row = { hour: Date; count: bigint | null };
export function completedHourlyReport(now: Date, enabled: boolean, rows: Row[], firstFullHour: Date | null) {
  const end = utcHour(now);
  const start = shiftUtcHours(end, -24);
  const first = enabled ? firstFullHour : null;
  const counts = new Map(rows.map(({ hour, count }) => [utcHourString(hour), count === null ? null : Number(count)]));
  const points = Array.from({ length: 24 }, (_, i) => {
    const date = shiftUtcHours(start, i);
    const hour = utcHourString(date);
    const count = enabled ? counts.get(hour) ?? null : null;
    // A real count survives pre-coverage, but its hour may be only partly measured.
    return { hour, count, ...(count !== null && (!first || date < first) ? { partial: true as const } : {}) };
  });
  const observed = points.filter(({ count }) => count !== null);
  return {
    enabled, from: utcHourString(start), toExclusive: utcHourString(end),
    availableFrom: first ? utcHourString(first) : null, observedHours: observed.length, points,
    total: observed.length ? observed.reduce((n, { count }) => n + (count ?? 0), 0) : null,
  };
}

export async function readCompletedHourlyReport(projectId: string, source: "browser" | "server", now = new Date()) {
  const enabled = projectEligibleForHourlyAnalytics(projectId);
  if (!enabled) return completedHourlyReport(now, false, [], null);
  const end = utcHour(now);
  const where = { project_id: projectId, hour: { gte: shiftUtcHours(end, -24), lt: end } };
  return prisma.$transaction(async tx => {
    const coverage = await tx.hourlyAnalyticsCoverage.findUnique({
      where: { project_id_source: { project_id: projectId, source } },
      select: { first_full_hour: true },
    });
    const first = coverage?.first_full_hour ?? null;
    const rows = source === "browser"
      ? (await tx.webAnalyticsHourly.groupBy({ by: ["hour"], where, _sum: { pageviews: true } }))
        .map(row => ({ hour: row.hour, count: row._sum.pageviews }))
      : (await tx.serverRequestHourly.groupBy({ by: ["hour"], where, _sum: { document_requests: true } }))
        .map(row => ({ hour: row.hour, count: row._sum.document_requests }));
    return completedHourlyReport(now, true, rows, first);
  }, { isolationLevel: "RepeatableRead" });
}
