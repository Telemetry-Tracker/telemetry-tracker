import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./db.js";
import { shiftUtcHours, utcHour, utcHourString } from "./hourly-analytics.js";
import { parseServerRequestRoutes } from "./server-request-counts.js";
import {
  isExactWebAnalyticsOrigin, oldestWebAnalyticsDay, parseWebAnalyticsRoutes, routeId, shiftUtcDays, utcDay, utcDayString, WEB_ANALYTICS_RETENTION_DAYS,
} from "./web-analytics-config.js";

const appLabel = z.string().regex(/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ._&-]{0,63}$/u).refine(value => value.trim() === value);
const envLabel = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/);
const dimension = { app: appLabel, environment: envLabel };
const selectors = z.object({ app: appLabel.optional(), environment: envLabel.optional() }).strict();
export type AnalyticsSource = "browser" | "server";
export type AnalyticsSelectors = z.infer<typeof selectors>;
export const analyticsMappingInput = z.object({
  browser: z.array(z.object({ origin: z.string().refine(isExactWebAnalyticsOrigin), ...dimension }).strict()).max(16),
  server: z.array(z.object({ routeId, ...dimension }).strict()).max(160),
}).strict().refine(data =>
  new Set(data.browser.map(row => row.origin)).size === data.browser.length &&
  new Set(data.server.map(row => row.routeId)).size === data.server.length,
);
export type AnalyticsMappings = z.infer<typeof analyticsMappingInput>;

export function splitAnalyticsScopeQuery(query: unknown) {
  if (!query || typeof query !== "object" || Array.isArray(query)) return null;
  const { app, environment, ...unscoped } = query as Record<string, unknown>;
  const parsed = selectors.safeParse({ app, environment });
  if (!parsed.success) return null;
  return { scope: app === undefined && environment === undefined ? null : parsed.data, unscoped };
}

const mappingColumns = { source: true, source_key: true, app: true, environment: true } as const;

export async function readAnalyticsMappings(projectId: string): Promise<AnalyticsMappings> {
  const rows = await prisma.analyticsScopeMapping.findMany({
    where: { project_id: projectId }, select: mappingColumns, orderBy: [{ source: "asc" }, { source_key: "asc" }],
  });
  return {
    browser: rows.filter(row => row.source === "browser").map(({ source_key: origin, app, environment }) => ({ origin, app, environment })),
    server: rows.filter(row => row.source === "server").map(({ source_key: routeId, app, environment }) => ({ routeId, app, environment })),
  };
}

export async function readAnalyticsScopeOptions(projectId: string, now = new Date()) {
  // Existing writes always add a matching same-source daily bucket when adding an hourly
  // bucket. Only read tagged daily buckets: the project/source/unit/bucket PK prefix lets
  // each source scan its 90-day range without reading hourly rows or other tenants.
  const oldest = oldestWebAnalyticsDay(now), today = utcDay(now);
  const rows = await prisma.$queryRaw<{ source: AnalyticsSource; app: string; environment: string }[]>`
    SELECT source, app, environment FROM "AnalyticsScopeMapping" WHERE project_id = ${projectId}
    UNION
    SELECT scoped.source, observed.app, observed.environment
      FROM (VALUES ('browser'), ('server')) AS scoped(source)
      CROSS JOIN LATERAL (
        SELECT DISTINCT app, environment FROM "AnalyticsScopeBucket"
        WHERE project_id = ${projectId} AND source = scoped.source AND unit = 'day'
          AND bucket BETWEEN CAST(${oldest} AS TIMESTAMPTZ) AND CAST(${today} AS TIMESTAMPTZ)
      ) observed
    ORDER BY app, environment
  `;
  return {
    browser: rows.filter(row => row.source === "browser").map(({ app, environment }) => ({ app, environment })),
    server: rows.filter(row => row.source === "server").map(({ app, environment }) => ({ app, environment })),
  };
}

export async function saveAnalyticsMappings(projectId: string, value: AnalyticsMappings): Promise<boolean> {
  return prisma.$transaction(async tx => {
    // Collectors hold a share lock on this project while writing counts; publication of mappings
    // and attribution cannot cross the same boundary. Never update unrelated collection settings.
    const project = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Project" WHERE id = ${projectId} AND deleted_at IS NULL FOR UPDATE
    `;
    if (!project.length) return false;
    const browser = await tx.webAnalyticsSettings.findUnique({ where: { project_id: projectId }, select: { allowed_origins: true } });
    const server = await tx.serverRequestSettings.findUnique({ where: { project_id: projectId }, select: { routes: true } });
    const origins = new Set(browser?.allowed_origins ?? []);
    const routes = new Set(parseServerRequestRoutes(server?.routes).map(row => row.id));
    if (value.browser.some(row => !origins.has(row.origin)) || value.server.some(row => !routes.has(row.routeId))) return false;
    const all = [
      ...value.browser.map(({ origin, ...fields }) => ({ source: "browser", source_key: origin, ...fields })),
      ...value.server.map(({ routeId, ...fields }) => ({ source: "server", source_key: routeId, ...fields })),
    ];
    // One scoped statement; stable mappings keep activation boundary across unrelated owner edits.
    await tx.$executeRaw`
      WITH approved AS (
        SELECT * FROM jsonb_to_recordset(CAST(${JSON.stringify(all)} AS JSONB))
          AS r(source TEXT, source_key TEXT, app TEXT, environment TEXT)
      ), removed AS (
        DELETE FROM "AnalyticsScopeMapping" m WHERE m.project_id = ${projectId}
        AND NOT EXISTS (SELECT 1 FROM approved a WHERE a.source = m.source AND a.source_key = m.source_key)
      )
      INSERT INTO "AnalyticsScopeMapping" (project_id, source, source_key, app, environment, starts_at)
      SELECT ${projectId}, source, source_key, app, environment, clock_timestamp() FROM approved
      ON CONFLICT (project_id, source, source_key) DO UPDATE SET app = excluded.app,
        environment = excluded.environment, starts_at = excluded.starts_at
      WHERE ("AnalyticsScopeMapping".app, "AnalyticsScopeMapping".environment) IS DISTINCT FROM
        (excluded.app, excluded.environment)
    `;
    return true;
  });
}

/** Same transaction as accepted server receipt and daily totals; existing credential/project scope already verified. */
export function scopedServerCountSql(projectId: string, date: Date, hour: Date | null, counts: unknown, hourly: boolean) {
  return Prisma.sql`
    WITH approved AS (
      SELECT m.app, m.environment, r."routeId", r.count
      FROM jsonb_to_recordset(CAST(${JSON.stringify(counts)} AS JSONB)) AS r("routeId" VARCHAR(64), count BIGINT)
      JOIN "AnalyticsScopeMapping" m ON m.project_id = ${projectId} AND m.source = 'server' AND m.source_key = r."routeId"
      -- Never relabel a queued legacy day or hourly window that began before mapping activation.
      WHERE (CAST(${hour ?? date} AS TIMESTAMPTZ) >= m.starts_at)
    ), units AS (
      SELECT 'day' AS unit, CAST(${date} AS TIMESTAMPTZ) AS bucket
      ${hour && hourly ? Prisma.sql`UNION ALL SELECT 'hour', CAST(${hour} AS TIMESTAMPTZ)` : Prisma.empty}
    )
    INSERT INTO "AnalyticsScopeBucket" (project_id, source, unit, bucket, app, environment, route_id, count)
    SELECT ${projectId}, 'server', unit, bucket, app, environment, "routeId", count FROM approved CROSS JOIN units
    ORDER BY unit, bucket, app, environment, "routeId"
    ON CONFLICT (project_id, source, unit, bucket, app, environment, route_id) DO UPDATE
    SET count = "AnalyticsScopeBucket".count + excluded.count
  `;
}

function rangeWhere(projectId: string, source: AnalyticsSource, scope: AnalyticsSelectors) {
  return { project_id: projectId, source, ...(scope.app ? { app: scope.app } : {}),
    ...(scope.environment ? { environment: scope.environment } : {}) };
}

const publicScope = (scope: AnalyticsSelectors, configured: boolean, observed: boolean) =>
  ({ app: scope.app ?? null, environment: scope.environment ?? null, configured, observed });

export async function readScopedDailyAnalytics(
  projectId: string, source: AnalyticsSource, scope: AnalyticsSelectors, range: { from: Date; to: Date },
) {
  const identity = rangeWhere(projectId, source, scope);
  const where = { ...identity, unit: "day", bucket: { gte: range.from, lte: range.to } };
  const [dayRows, routeRows, mappings, settings] = await prisma.$transaction([
    prisma.analyticsScopeBucket.groupBy({ by: ["bucket"], where, orderBy: { bucket: "asc" }, _sum: { count: true } }),
    prisma.analyticsScopeBucket.groupBy({ by: ["route_id"], where, orderBy: { route_id: "asc" }, _sum: { count: true } }),
    prisma.analyticsScopeMapping.count({ where: identity }),
    source === "browser"
      ? prisma.webAnalyticsSettings.findUnique({ where: { project_id: projectId }, select: { routes: true } })
      : prisma.serverRequestSettings.findUnique({ where: { project_id: projectId }, select: { routes: true } }),
  ], { isolationLevel: "RepeatableRead" });
  const scopeMeta = publicScope(scope, mappings > 0, dayRows.length > 0);
  const seen = new Map(dayRows.map(row => [utcDayString(row.bucket), Number(row._sum!.count)]));
  const points = [];
  for (let d = range.from; d <= range.to; d = shiftUtcDays(d, 1)) {
    const day = utcDayString(d);
    points.push({ day, count: seen.get(day) ?? null });
  }
  const labels = new Map((source === "browser" ? parseWebAnalyticsRoutes(settings?.routes) : parseServerRequestRoutes(settings?.routes))
    .map(row => [row.id, row]));
  const routes = routeRows.map(row => ({ ...(labels.get(row.route_id) ??
    { id: row.route_id, label: row.route_id, category: "Other" }), count: Number(row._sum!.count) }))
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
  const shared = { from: utcDayString(range.from), to: utcDayString(range.to), retentionDays: WEB_ANALYTICS_RETENTION_DAYS, scope: scopeMeta };
  const total = dayRows.length ? [...seen.values()].reduce((sum, count) => sum + count, 0) : null;
  return source === "browser" ? {
    ...shared, totalPageviews: total, days: points.map(({ day: date, count: pageviews }) => ({ date, pageviews })),
    routes: routes.map(({ count: pageviews, ...row }) => ({ ...row, pageviews })),
  } : {
    ...shared, totals: { documentRequests: total }, daily: points.map(({ day, count: documentRequests }) => ({ day, documentRequests })),
    routes: routes.map(({ count: documentRequests, ...row }) => ({ ...row, documentRequests })),
  };
}

export async function readScopedHourlyAnalytics(projectId: string, source: AnalyticsSource, scope: AnalyticsSelectors, enabled: boolean, now = new Date()) {
  const end = utcHour(now), start = shiftUtcHours(end, -24);
  const identity = rangeWhere(projectId, source, scope);
  const where = { ...identity, unit: "hour", bucket: { gte: start, lt: end } };
  const [rows, count, earliest] = await prisma.$transaction([
    prisma.analyticsScopeBucket.groupBy({ by: ["bucket"], where: enabled ? where : { ...where, project_id: { in: [] } }, orderBy: { bucket: "asc" }, _sum: { count: true } }),
    prisma.analyticsScopeMapping.count({ where: identity }),
    prisma.analyticsScopeBucket.findFirst({ where: { ...identity, unit: "hour" }, orderBy: { bucket: "asc" }, select: { bucket: true } }),
  ], { isolationLevel: "RepeatableRead" });
  const first = enabled && earliest ? shiftUtcHours(earliest.bucket, 1) : null;
  const seen = new Map(rows.map(row => [utcHourString(row.bucket), Number(row._sum!.count)]));
  const points = Array.from({ length: 24 }, (_, i) => {
    const date = shiftUtcHours(start, i), hour = utcHourString(date);
    const value = seen.get(hour) ?? null;
    return { hour, count: value, ...(value !== null && (!first || date < first) ? { partial: true } : {}) };
  });
  return {
    enabled, from: utcHourString(start), toExclusive: utcHourString(end),
    availableFrom: first ? utcHourString(first) : null, observedHours: rows.length, points,
    total: rows.length ? [...seen.values()].reduce((sum, n) => sum + n, 0) : null,
    scope: publicScope(scope, count > 0, rows.length > 0),
  };
}
