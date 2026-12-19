import { z } from "zod";

export const WEB_ANALYTICS_COLLECT_PATH = "/api/v1/web-analytics/collect";
export const SERVER_REQUEST_COUNTS_BATCH_PATH = "/api/v1/server-request-counts/batch";
export const DAILY_UNIQUE_VISITORS_READINESS_PATH = "/api/v1/daily-unique-visitors/readiness";
export const DAILY_UNIQUE_VISITORS_FINALIZED_PATH = "/api/v1/daily-unique-visitors/finalized";
export const WEB_ANALYTICS_RETENTION_DAYS = 90;
export const WEB_ANALYTICS_MAX_ORIGINS = 16;
export const WEB_ANALYTICS_MAX_ROUTES = 50;
const MS_PER_DAY = 86_400_000;

export function isWebAnalyticsCollectorPath(raw?: string): boolean {
  const path = raw?.split("?", 1)[0];
  return path === WEB_ANALYTICS_COLLECT_PATH || path === `${WEB_ANALYTICS_COLLECT_PATH}/`;
}

export function analyticsIntakePath(raw?: string): string | undefined {
  if (isWebAnalyticsCollectorPath(raw)) return WEB_ANALYTICS_COLLECT_PATH;
  const path = raw?.split("?", 1)[0];
  if (path === DAILY_UNIQUE_VISITORS_READINESS_PATH || path === `${DAILY_UNIQUE_VISITORS_READINESS_PATH}/`) {
    return DAILY_UNIQUE_VISITORS_READINESS_PATH;
  }
  if (path === DAILY_UNIQUE_VISITORS_FINALIZED_PATH || path === `${DAILY_UNIQUE_VISITORS_FINALIZED_PATH}/`) {
    return DAILY_UNIQUE_VISITORS_FINALIZED_PATH;
  }
  return path === SERVER_REQUEST_COUNTS_BATCH_PATH || path === `${SERVER_REQUEST_COUNTS_BATCH_PATH}/` ? SERVER_REQUEST_COUNTS_BATCH_PATH : undefined;
}

/** Fastify's default 404 message embeds the raw URL outside its request serializer. */
export function redactCollectorNotFoundLog(line: string): string {
  if (!line.includes(WEB_ANALYTICS_COLLECT_PATH) && !line.includes(SERVER_REQUEST_COUNTS_BATCH_PATH) &&
    !line.includes(DAILY_UNIQUE_VISITORS_FINALIZED_PATH) && !line.includes(DAILY_UNIQUE_VISITORS_READINESS_PATH)) return line;
  try {
    const record = JSON.parse(line) as { msg?: unknown };
    if (typeof record.msg === "string" && record.msg.startsWith("Route ") &&
      analyticsIntakePath(record.msg.slice(record.msg.indexOf(":") + 1, -" not found".length))) {
      record.msg = "Unsupported web analytics collector method";
      return `${JSON.stringify(record)}\n`;
    }
    return line;
  } catch {
    return ""; // A non-JSON line containing the collector path is not a trusted log shape.
  }
}

/** No wildcard, path, search, hash, credentials, or implicit canonicalization. */
export function isExactWebAnalyticsOrigin(raw: string): boolean {
  if (raw.length > 255) return false;
  try {
    const u = new URL(raw);
    const loopback = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
    return raw === u.origin && !u.hostname.includes("*") && (u.protocol === "https:" || (u.protocol === "http:" && loopback));
  } catch {
    return false;
  }
}

export const routeId = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/).refine((value) => value === value.trim());
const plainLabel = (max: number) => z.string().min(1).max(max)
  .refine((value) => value === value.trim() && /^[\p{L}\p{M}\p{N} _&-]+$/u.test(value));
export const webAnalyticsRoute = z.object({ id: routeId, label: plainLabel(64), category: plainLabel(32) }).strict();
export const routes = z.array(webAnalyticsRoute).max(WEB_ANALYTICS_MAX_ROUTES);
const origins = z.array(z.string().refine(isExactWebAnalyticsOrigin)).max(WEB_ANALYTICS_MAX_ORIGINS);

export const webAnalyticsSettingsInput = z.object({ enabled: z.boolean(), allowedOrigins: origins, routes }).strict()
  .refine((s) => new Set(s.allowedOrigins).size === s.allowedOrigins.length &&
    new Set(s.routes.map((r) => r.id)).size === s.routes.length &&
    (!s.enabled || (s.allowedOrigins.length > 0 && s.routes.length > 0)));
export const webAnalyticsCollectInput = z.object({ projectId: z.string().uuid(), routeId }).strict();
export type WebAnalyticsRoute = z.infer<typeof webAnalyticsRoute>;

export function parseWebAnalyticsRoutes(value: unknown): WebAnalyticsRoute[] {
  const parsed = routes.safeParse(value);
  return parsed.success ? parsed.data : [];
}

export function utcDayString(value: Date): string { return value.toISOString().slice(0, 10); }
export function utcDay(value: Date): Date { return new Date(`${utcDayString(value)}T00:00:00Z`); }
export function shiftUtcDays(day: Date, count: number): Date { return new Date(day.getTime() + count * MS_PER_DAY); }
export function oldestWebAnalyticsDay(now: Date): Date { return shiftUtcDays(utcDay(now), 1 - WEB_ANALYTICS_RETENTION_DAYS); }

function parseDay(raw: unknown): Date | null {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const day = new Date(`${raw}T00:00:00Z`);
  return Number.isNaN(day.getTime()) || utcDayString(day) !== raw ? null : day;
}

export function webAnalyticsReportRange(query: unknown, now: Date): { from: Date; to: Date } | null {
  if (!query || typeof query !== "object" || Array.isArray(query)) return null;
  const values = query as { from?: unknown; to?: unknown };
  if (Object.keys(values).some((key) => key !== "from" && key !== "to")) return null;
  const today = utcDay(now);
  const oldest = oldestWebAnalyticsDay(now);
  const to = values.to === undefined ? today : parseDay(values.to);
  if (!to || to < oldest || to > today) return null;
  const defaultFrom = shiftUtcDays(to, -29);
  const from = values.from === undefined ? (defaultFrom < oldest ? oldest : defaultFrom) : parseDay(values.from);
  return from && from >= oldest && from <= to ? { from, to } : null;
}

/** Fixed window and bounded memory. Keys are project UUIDs only, never visitor/network identifiers. */
export function createWebAnalyticsLimiter({ globalMax = 6_000, projectMax = 1_000 } = {}) {
  let window = -1;
  let seen = 0;
  const projects = new Map<string, number>();
  function update(now: number) {
    const current = Math.floor(now / 60_000);
    if (current !== window) { window = current; seen = 0; projects.clear(); }
  }
  return {
    allowGlobal(now: number) {
      update(now);
      if (seen >= globalMax) return false;
      seen++;
      return true;
    },
    allowProject(projectId: string, now: number) {
      update(now);
      const count = projects.get(projectId) ?? 0;
      if (count >= projectMax || (count === 0 && projects.size >= globalMax)) return false;
      projects.set(projectId, count + 1);
      return true;
    },
  };
}
