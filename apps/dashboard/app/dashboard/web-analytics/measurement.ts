import { WEB_ANALYTICS_PATH, type WebAnalyticsReport } from "./model";
import { SERVER_COUNTS_PATH, type ServerCountReport } from "./server/model";

export const measurements = {
  browser: { href: WEB_ANALYTICS_PATH, label: "Consented browser pageviews" },
  server: { href: SERVER_COUNTS_PATH, label: "Server document requests" },
} as const;
export type Measurement = keyof typeof measurements;
export type MeasurementReading = { value: number | null; note?: string };
type BrowserResult = Awaited<ReturnType<typeof import("./server").loadWebAnalytics>>;
type ServerResult = Awaited<ReturnType<typeof import("./server/load").loadServerCounts>>;

export function browserReading(result: BrowserResult): MeasurementReading {
  if (result.state === "ready") return { value: result.report.totalPageviews };
  if (result.state === "disabled") return { value: null, note: "Collection is off" };
  return { value: null, note: "Unavailable" };
}
export function serverReading(result: ServerResult): MeasurementReading {
  if (result.state === "ready") return { value: result.report.totals.documentRequests,
    note: !result.settings.available ? "Retained counts · intake unavailable" : !result.settings.enabled ? "Retained counts · collection is off" : undefined };
  return { value: null, note: "Unavailable" };
}

/** Adapt one source to the existing chart presentation without combining metrics. */
export function serverChart(report: ServerCountReport): WebAnalyticsReport {
  return {
    from: report.from, to: report.to, retentionDays: report.retentionDays,
    totalPageviews: report.totals.documentRequests,
    days: report.daily.map(({ day, documentRequests }) => ({ date: day, pageviews: documentRequests })),
    routes: report.routes.map(({ documentRequests, ...route }) => ({ ...route, pageviews: documentRequests })),
  };
}
