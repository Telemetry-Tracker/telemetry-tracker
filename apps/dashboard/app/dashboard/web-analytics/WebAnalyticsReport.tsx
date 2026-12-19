import { ChartNoAxesColumn, Route } from "lucide-react";
import { highestRoutes, type WebAnalyticsReport as Report } from "./model";

const number = new Intl.NumberFormat("en-US");
const day = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const shortDate = (date: string) => day.format(Date.parse(date + "T00:00:00Z"));

function chartCeiling(peak: number) {
  const step = Math.max(2, 2 * 10 ** Math.floor(Math.log10(Math.max(1, peak / 2)) - 0.6));
  return Math.ceil(peak / step) * step;
}

export function WebAnalyticsReport({ report, server = false, workspace = false }: { report: Report; server?: boolean; workspace?: boolean }) {
  const metric = server ? "document requests" : "pageviews";
  const label = server ? "Server document requests" : "Consented browser pageviews";
  const rows = highestRoutes(report.routes);
  const ceiling = chartCeiling(Math.max(1, ...report.days.map((item) => item.pageviews)));
  const dateLabels = [...new Set([0, ...[0.25, 0.5, 0.75].map((n) => Math.round((report.days.length - 1) * n)), report.days.length - 1])]
    .filter((index) => report.days[index]);
  if (!report.totalPageviews) {
    return (
      <section className="rounded-xl border border-border bg-card px-6 py-10" aria-labelledby="analytics-empty-title">
        <ChartNoAxesColumn aria-hidden className="mb-3 size-5 text-brand" />
        <h2 className="text-base font-semibold" id="analytics-empty-title">No measured {metric}</h2>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">Nothing was counted for {shortDate(report.from)} to {shortDate(report.to)} (UTC). {server ? "Check your server producer and route allowlist, or select a longer period." : "Check that your website uses an allowed origin and sends a configured route ID, or select a longer period."}</p>
      </section>
    );
  }
  return (
    <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <section className="min-w-0 rounded-xl border border-border bg-card p-5 sm:p-6" aria-labelledby="pageviews-title">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-medium text-muted-foreground" id="pageviews-title">{label} by day</h2>
          </div>
          <div className="flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground">
            <ChartNoAxesColumn aria-hidden className="size-3.5 text-brand" /> UTC days
          </div>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{shortDate(report.from)} to {shortDate(report.to)}</p>
        <div className="mt-7 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2" aria-hidden="true">
          <div className="flex h-52 flex-col justify-between pb-0.5 text-right text-xs tabular-nums text-muted-foreground">
            {[ceiling, Math.round(ceiling / 2), 0].map((tick, index) => <span key={index}>{number.format(tick)}</span>)}
          </div>
          <div className="relative flex h-52 items-end gap-[2px] sm:gap-1">
            <div className="pointer-events-none absolute inset-0 flex flex-col justify-between" aria-hidden="true">
              {Array.from({ length: 5 }, (_, index) => <div key={index} className="border-t border-border" />)}
            </div>
            {report.days.map((item) => (
              <div key={item.date} title={`${shortDate(item.date)} UTC · ${number.format(item.pageviews)} ${metric}`}
                className="relative z-10 min-w-0 flex-1 rounded-t [min-height:1px]"
                style={{ backgroundImage: "linear-gradient(to top, color-mix(in srgb, var(--brand) 48%, transparent), var(--brand))", height: `${100 * item.pageviews / ceiling}%` }} />
            ))}
          </div>
          <div className="col-start-2 flex justify-between gap-1 text-2xs tabular-nums text-muted-foreground sm:text-xs">
            {dateLabels.map((i) => <span key={i}>{shortDate(report.days[i]!.date)}</span>)}
          </div>
        </div>
        <details className="mt-4 text-xs text-muted-foreground">
          <summary className="w-fit cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Daily values</summary>
          <table className="mt-3 w-full table-fixed text-left">
            <thead><tr className="border-b border-border"><th className="pb-2 font-medium" scope="col">Date (UTC)</th><th className="pb-2 text-right font-medium" scope="col">{server ? "Requests" : "Pageviews"}</th></tr></thead>
            <tbody>{report.days.map((item) => <tr key={item.date} className="border-b border-border"><td className="py-2"><time dateTime={item.date}>{item.date}</time></td><td className="py-2 text-right tabular-nums">{number.format(item.pageviews)}</td></tr>)}</tbody>
          </table>
        </details>
      </section>
      <section className="min-w-0 rounded-xl border border-border bg-card p-5 sm:p-6" aria-labelledby="top-routes-title">
        <h2 className="flex items-center gap-2 text-base font-semibold" id="top-routes-title"><Route aria-hidden className="size-4 text-brand" /> Top routes</h2>
        <p className="mt-1 text-xs text-muted-foreground">{workspace ? "Up to 25 observed routes, separated by project. Totals include all accessible projects." : server ? "Measured routes for this source, including retained historical routes." : "Only routes on this project’s allowlist."}</p>
        {rows.length ? (
          <ol className="mt-4 space-y-3">
            {rows.map((row) => (
              <li key={row.id} className="border-b border-border pb-3 last:border-0 last:pb-0">
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0 break-words"><span className="block text-sm font-medium">{row.label}</span><span className="block text-2xs text-muted-foreground">{row.category}</span></div>
                  <span className="shrink-0 text-sm font-semibold tabular-nums" aria-label={`${number.format(row.pageviews)} ${metric}`}>{number.format(row.pageviews)}</span>
                </div>
                <div aria-hidden="true" className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-brand" style={{ opacity: 0.75, width: `${100 * row.pageviews / rows[0]!.pageviews}%` }} />
                </div>
              </li>
            ))}
          </ol>
        ) : <p className="mt-4 text-sm text-muted-foreground">No routes had recorded {metric}.</p>}
      </section>
    </div>
  );
}
