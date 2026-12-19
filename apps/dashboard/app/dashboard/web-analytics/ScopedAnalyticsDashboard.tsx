import { PageTitle } from "@/app/components/PageTitle";
import { AnalyticsPeriodNav } from "./AnalyticsPeriodNav";
import { HOURLY_PERIOD, countPartialHours } from "./hourly-model";
import { HourlyReportChart } from "./HourlyReportChart";
import { loadScopedAnalytics } from "./scoped-report-server";
import { appendScope, type ScopeSelectors } from "./scope-model";
import { explicitAnalyticsDays, parseWebAnalyticsRange, webAnalyticsWindow, type AnalyticsQuery } from "./model";
import { MeasurementCards } from "./MeasurementCards";
import { measurements, type Measurement, type MeasurementReading } from "./measurement";

type Ready = Extract<NonNullable<Awaited<ReturnType<typeof loadScopedAnalytics>>>["browser"], { state: "ready" }>;
type Daily = NonNullable<Ready["daily"]>;
const number = new Intl.NumberFormat("en-US");
const day = new Intl.DateTimeFormat("en", { month:"short", day:"numeric", timeZone:"UTC" });
const shortDate = (date: string) => day.format(Date.parse(date + "T00:00:00Z"));

function ScopedDailyChart({ report, source }: { report: Daily; source: Measurement }) {
  const max = Math.max(1, ...report.points.map(point => point.count ?? 0));
  const unknown = report.points.some(point => point.count === null);
  const x = [...new Set([0, ...[0.25, 0.5, 0.75].map(n => Math.round((report.points.length - 1) * n)), report.points.length - 1])];
  return <div className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
    <section aria-label={`Tagged ${measurements[source].label.toLowerCase()} by day`} className="min-w-0 rounded-xl border border-border bg-card p-5">
      <h2 className="text-sm font-medium">{measurements[source].label} by day · Tagged only</h2>
      <p className="mt-1 text-xs text-muted-foreground">{shortDate(report.from)} to {shortDate(report.to)} (UTC)</p>
      <div className="mt-6 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2" aria-hidden="true">
        <div className="flex h-44 flex-col justify-between pb-0.5 text-right text-xs tabular-nums text-muted-foreground">
          {[...new Set([max, Math.floor(max / 2), 0])].map(tick => <span key={tick}>{number.format(tick)}</span>)}
        </div>
        <div className="relative flex h-44 items-end gap-[2px] sm:gap-1">
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
            {Array.from({ length: 5 }, (_, i) => <div key={i} className="border-t border-border" />)}
          </div>
          {report.points.map(point => <div key={point.date} data-day-state={point.count === null ? "unknown" : "observed"}
            title={`${shortDate(point.date)} UTC · ${point.count === null ? "No tagged data" : number.format(point.count)}`}
            className={`relative z-10 min-w-0 flex-1 ${point.count === null ? "h-full border-b border-dashed border-muted-foreground/40" : "min-h-0.5 rounded-t"}`}
            style={point.count === null
              ? { backgroundImage:"repeating-linear-gradient(135deg, transparent, transparent 4px, color-mix(in srgb, var(--muted-foreground) 18%, transparent) 5px, transparent 6px)" }
              : { height:`${100 * point.count / max}%`, backgroundImage:"linear-gradient(to top, color-mix(in srgb, var(--brand) 48%, transparent), var(--brand))" }} />)}
        </div>
        <div className="col-start-2 flex justify-between gap-1 text-xs tabular-nums text-muted-foreground">
          {x.map(i => report.points[i] && <span key={i}>{shortDate(report.points[i].date)}</span>)}
        </div>
      </div>
      {unknown && <p className="mt-3 text-xs text-muted-foreground">Shaded days have no tagged data. They are not zero.</p>}
      <details className="mt-4 text-xs text-muted-foreground">
        <summary className="cursor-pointer">Daily values</summary>
        <table className="mt-2 w-full table-fixed text-left">
          <thead><tr><th scope="col">Date (UTC)</th><th scope="col" className="text-right">Tagged count</th></tr></thead>
          <tbody>{report.points.map(point => <tr key={point.date}><td className="py-2"><time dateTime={point.date}>{point.date}</time></td>
            <td className="py-2 text-right tabular-nums">{point.count === null ? "No tagged data" : number.format(point.count)}</td></tr>)}</tbody>
        </table>
      </details>
    </section>
    <section aria-label="Top tagged routes" className="rounded-xl border border-border bg-card p-5">
      <h2 className="text-sm font-semibold">Top tagged routes</h2>
      <ol className="mt-3 space-y-3">{report.routes.map(route => <li key={route.id} className="flex items-start justify-between gap-3 border-b border-border pb-2 text-sm">
        <span className="min-w-0 break-words">{route.label}<span className="block text-xs text-muted-foreground">{route.category}</span></span>
        <span className="shrink-0 tabular-nums">{number.format(route.count)}</span>
      </li>)}</ol>
    </section>
  </div>;
}

function read(result: NonNullable<Awaited<ReturnType<typeof loadScopedAnalytics>>>["browser"]): MeasurementReading {
  if (result.state !== "ready") return { value: null, note: "Filtered report unavailable" };
  if (result.total === null) return { value: null, note: !result.scope.configured ? "No source mapped to this selection" : "No tagged data in this range" };
  const partial = result.hourly && countPartialHours(result.hourly);
  return { value:result.total, note:partial ? "Tagged counts · includes partially measured hours" : "Tagged counts only" };
}

export async function ScopedAnalyticsDashboard({ query, selectors, initialSource }: {
  query: AnalyticsQuery; selectors: ScopeSelectors; initialSource?: Measurement;
}) {
  const range = parseWebAnalyticsRange(query.days);
  const explicit = explicitAnalyticsDays(query);
  const hourly = query.period === HOURLY_PERIOD;
  const result = await loadScopedAnalytics(selectors, hourly ? "hourly" : explicit ?? webAnalyticsWindow(range));
  const browser = result?.browser.state === "ready" ? result.browser : undefined;
  const server = result?.server.state === "ready" ? result.server : undefined;
  const source = initialSource ?? (query.source === "browser" ? "browser" :
    server?.scope.observed && !browser?.scope.observed ? "server" :
    !browser?.scope.configured && server?.scope.configured ? "server" : "browser");
  const selected = result?.[source];
  const base = new URLSearchParams(hourly ? { period:HOURLY_PERIOD } : explicit ?? { days:String(range) });
  const scoped = appendScope(new URLSearchParams(base), selectors);
  const clearHref = `${measurements[source].href}?${base}${source === "browser" ? "&source=browser" : ""}`;
  return <div className="space-y-4 pb-8">
    <PageTitle title="Web Analytics" context={result ? `${result.project.name} · Tagged website measurement` : "Tagged website measurement"}
      actions={<AnalyticsPeriodNav source={source} current={hourly ? HOURLY_PERIOD : explicit ? undefined : range} filters={selectors} />} />
    <section aria-label="Selected App and Env filters" className="rounded-xl border border-border bg-card p-4 text-sm">
      <p>App: <strong>{selectors.app ?? "All"}</strong> · Env: <strong>{selectors.environment ?? "All"}</strong></p>
      <p className="mt-1 text-xs text-muted-foreground">Only matching tagged data is shown. Older project-wide counts were not backfilled.</p>
      <a href={clearHref} className="mt-2 inline-block text-sm text-brand hover:underline">Clear App and Env filters</a>
    </section>
    {result && <MeasurementCards browser={read(result.browser)} server={read(result.server)} selected={source} query={`?${scoped}`} />}
    {selected?.state === "ready" && selected.hourly?.enabled && selected.total !== null &&
      <HourlyReportChart report={selected.hourly} source={source} />}
    {selected?.state === "ready" && selected.daily && selected.total !== null &&
      <ScopedDailyChart report={selected.daily} source={source} />}
    {(!selected || selected.state !== "ready" || selected.total === null) && <section className="rounded-xl border border-border bg-card p-5">
      <h2 className="font-semibold">{selected?.state === "ready" ?
        selected.scope.configured ? "No tagged data for this selection" : "This source is not mapped to this selection"
        : "Filtered Web Analytics unavailable"}</h2>
      <p className="mt-1 text-sm text-muted-foreground">No untagged data is substituted, and unavailable does not mean zero.</p>
      <a href="/dashboard/settings/web-analytics" className="mt-2 inline-block text-sm text-brand hover:underline">Owners: configure App and Env in collection settings</a>
    </section>}
  </div>;
}
