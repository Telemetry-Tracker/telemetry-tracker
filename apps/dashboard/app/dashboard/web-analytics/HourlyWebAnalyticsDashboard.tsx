import { PageTitle } from "@/app/components/PageTitle";
import { loadHourlyAnalytics } from "./hourly-server";
import { countPartialHours, HOURLY_PERIOD, type HourlyReport } from "./hourly-model";
import { MeasurementCards } from "./MeasurementCards";
import { HourlyReportChart } from "./HourlyReportChart";
import { AnalyticsPeriodNav } from "./AnalyticsPeriodNav";
import { measurements, type Measurement, type MeasurementReading } from "./measurement";
import type { AnalyticsQuery } from "./model";

function reading(result: { state: string; report?: HourlyReport }): MeasurementReading {
  if (!result.report) return { value: null, note: "Hourly report unavailable" };
  const report = result.report;
  if (!report.enabled) return { value: null, note: "Hourly collection unavailable for this project" };
  if (report.total === null) return { value: null, note: "No hourly data" };
  const coverage = report.observedHours < 24 ? `${report.observedHours} of 24 hours observed` : null;
  const partialCount = countPartialHours(report);
  const partial = partialCount === 1 ? "Includes a partially measured hour" : partialCount > 1 ? `Includes ${partialCount} partially measured hours` : null;
  return { value: report.total, note: [coverage, partial].filter(Boolean).join(" · ") || undefined };
}

export async function HourlyWebAnalyticsDashboard({ query, initialSource }: {
  query: AnalyticsQuery; initialSource?: Measurement;
}) {
  const result = await loadHourlyAnalytics();
  const project = result.state === "ready" ? result.project : undefined;
  const browserReport = result.state === "ready" && result.browser.state === "ready" ? result.browser.report : undefined;
  const serverReport = result.state === "ready" && result.server.state === "ready" ? result.server.report : undefined;
  const source = initialSource ?? (query.source === "browser" || browserReport?.total != null || serverReport?.total == null ? "browser" : "server");
  const report = source === "browser" ? browserReport : serverReport;
  return <div className="space-y-4 pb-8">
    <PageTitle title="Web Analytics" context={project ? `${project.name} · Last 24 completed hours` : "Hourly website measurement"}
      actions={<AnalyticsPeriodNav source={source} current={HOURLY_PERIOD} />} />
    {result.state === "ready" ? <>
      <MeasurementCards
        browser={reading(result.browser)} server={reading(result.server)} selected={source} query={`?period=${HOURLY_PERIOD}`} />
      {report?.enabled ? <HourlyReportChart report={report} source={source} /> : <p className="rounded-xl border border-border bg-card p-5">
        {report ? "Hourly collection is unavailable for this project." : `Hourly ${measurements[source].label.toLowerCase()} are unavailable. This does not mean zero.`}
      </p>}
      <p className="pl-1 text-xs text-muted-foreground">Browser pageviews and server document requests are separate, never added together. The last 24 completed UTC hours are shown.</p>
    </> : <p role={result.state === "failure" ? "alert" : undefined} className="rounded-xl border border-border bg-card p-5">
      {result.state === "noProject" ? "Select an accessible project to see hourly Web Analytics."
        : result.state === "forbidden" ? "Project-wide access is required to see hourly Web Analytics."
          : "Hourly Web Analytics is unavailable. This does not mean zero."}
    </p>}
  </div>;
}
