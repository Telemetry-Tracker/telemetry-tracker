import { z } from "zod";

export const WEB_ANALYTICS_PATH = "/dashboard/web-analytics";
export const webAnalyticsRanges = [7, 30, 90] as const;
export type WebAnalyticsRange = (typeof webAnalyticsRanges)[number];

const route = z.object({ id: z.string(), label: z.string(), category: z.string() });
export const settingsInputSchema = z.object({
  enabled: z.boolean(),
  allowedOrigins: z.array(z.string()).max(100),
  routes: z.array(route).max(500),
}).strict();

export const settingsSchema = settingsInputSchema.extend({
  retentionDays: z.number().int().positive(),
  canManageSettings: z.boolean(),
});
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const pageviews = z.number().int().nonnegative();
export const reportSchema = z.object({
  from: date,
  to: date,
  retentionDays: z.number().int().positive(),
  totalPageviews: pageviews,
  days: z.array(z.object({ date, pageviews })).max(90),
  routes: z.array(route.extend({ pageviews })),
});
export type WebAnalyticsSettings = z.infer<typeof settingsSchema>;
export type WebAnalyticsSettingsInput = z.infer<typeof settingsInputSchema>;
export type WebAnalyticsReport = z.infer<typeof reportSchema>;
export type AnalyticsSaveResult =
  | { ok: true; settings: WebAnalyticsSettings }
  | { ok: false; message: string };

export function parseWebAnalyticsRange(value: string | string[] | undefined): WebAnalyticsRange {
  const first = Array.isArray(value) ? value[0] : value;
  return first === "7" ? 7 : first === "90" ? 90 : 30;
}

export function webAnalyticsWindow(range: WebAnalyticsRange, now = new Date()) {
  const to = now.toISOString().slice(0, 10);
  const from = new Date(Date.parse(to + "T00:00:00Z") - (range - 1) * 86_400_000)
    .toISOString().slice(0, 10);
  return { from, to };
}

export function highestRoutes(rows: WebAnalyticsReport["routes"]) {
  return rows.filter((row) => row.pageviews > 0).sort((a, b) =>
    b.pageviews - a.pageviews || a.label.localeCompare(b.label),
  );
}
