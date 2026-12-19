import { parseServerRequestHour } from "./hourly-analytics.js";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { routeId, shiftUtcDays, utcDay, utcDayString, webAnalyticsRoute, type WebAnalyticsRoute } from "./web-analytics-config.js";

export const SERVER_REQUEST_MAX_ROUTES = 160;
const SERVER_REQUEST_MAX_BATCH_ROUTES = 50;
const serverRequestRoutes = z.array(webAnalyticsRoute).max(SERVER_REQUEST_MAX_ROUTES);

export function parseServerRequestRoutes(value: unknown): WebAnalyticsRoute[] {
  const parsed = serverRequestRoutes.safeParse(value);
  return parsed.success ? parsed.data : [];
}

const tokenPattern = /^TTDOC1\.([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.([A-Za-z0-9_-]{43})$/;
const uuidV4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const input = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  hour: z.string().optional(),
  batchId: z.string().regex(uuidV4),
  counts: z.array(z.object({ routeId, count: z.number().int().min(1).max(100_000) }).strict()).min(1).max(SERVER_REQUEST_MAX_BATCH_ROUTES),
}).strict().refine(value => new Set(value.counts.map(row => row.routeId)).size === value.counts.length);

export const serverRequestSettingsInput = z.object({ enabled: z.boolean(), routes: serverRequestRoutes }).strict().refine(
  data => new Set(data.routes.map(r => r.id)).size === data.routes.length && (!data.enabled || data.routes.length > 0),
);

export const serverRequestIntakeEnabled = () => process.env.TT_SERVER_REQUEST_COUNTS_ENABLED === "true";
// This cap is snapped once when the Fastify plugin registers. Missing is
// the safe default; an explicit typo, zero or overflow disables collection.
export function serverRequestInstallBatchLimit(raw = process.env.TT_SERVER_REQUEST_COUNTS_MAX_BATCHES_PER_MINUTE): number | null {
  if (raw === undefined) return 12;
  if (!/^[1-9][0-9]{0,2}$/.test(raw)) return null;
  const limit = Number(raw);
  return limit <= 120 ? limit : null;
}

const canonicalProjectId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
type ProjectScope = "all" | ReadonlySet<string> | null;

/** Unset deliberately opens installation eligibility; any invalid explicit setting closes it. */
export function serverRequestInstallProjectScope(raw = process.env.TT_SERVER_REQUEST_COUNTS_ALLOWED_PROJECT_IDS): ProjectScope {
  if (raw === undefined) return "all";
  // At most eight 36-character IDs plus seven separators.
  if (!raw || raw.length > 295) return null;
  const ids = raw.split(",");
  if (ids.length > 8 || ids.some(id => !canonicalProjectId.test(id)) || new Set(ids).size !== ids.length) return null;
  return new Set(ids);
}

export function projectEligibleForServerRequests(scope: ProjectScope, projectId: string): boolean {
  return scope === "all" || (scope?.has(projectId.toLowerCase()) ?? false);
}

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export function issueServerRequestCredential(projectId: string): { token: string; digest: string } {
  const token = `TTDOC1.${projectId.toLowerCase()}.${randomBytes(32).toString("base64url")}`;
  if (!tokenPattern.test(token)) throw new Error("Invalid project credential scope");
  return { token, digest: hash(token) };
}
export function readServerRequestCredential(header: string | undefined) {
  const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
  const match = tokenPattern.exec(token);
  return match ? { projectId: match[1], digest: hash(token) } : null;
}
export function serverRequestDigestMatches(provided: string, stored: string | null) {
  return !!stored && /^[a-f0-9]{64}$/.test(stored) && /^[a-f0-9]{64}$/.test(provided) && timingSafeEqual(Buffer.from(provided), Buffer.from(stored));
}
export function parseServerRequestBatch(body: unknown, now: Date) {
  const result = input.safeParse(body);
  if (!result.success) return null;
  const { day, hour, counts, batchId } = result.data;
  const date = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || utcDayString(date) !== day || date > utcDay(now) || date < shiftUtcDays(utcDay(now), -2)) return null;
  const hourDate = hour === undefined ? null : parseServerRequestHour(hour, day, now);
  if (hour !== undefined && !hourDate) return null;
  const normalized = [...counts].sort((a,b) => a.routeId.localeCompare(b.routeId));
  // Preserve the historical digest exactly for existing retries without an hour.
  return { day, date, hourDate, batchId, counts: normalized,
    digest: hash(JSON.stringify(hourDate ? [day, normalized, hour] : [day, normalized])) };
}
