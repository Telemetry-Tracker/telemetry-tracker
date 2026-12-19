import { ChartNoAxesColumn } from "lucide-react";
import { countPartialHours, isPartialHourlyPoint, type HourlyReport } from "./hourly-model";
import { measurements, type Measurement } from "./measurement";

const number = new Intl.NumberFormat("en-US");
const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC", hourCycle: "h23" });
const dateTime = new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC", hourCycle: "h23" });
const showHour = (value: string) => dateTime.format(Date.parse(value));

export function HourlyReportChart({ report, source }: { report: HourlyReport; source: Measurement }) {
  const known = report.observedHours;
  const partial = countPartialHours(report);
  const max = Math.max(1, ...report.points.map(point => point.count ?? 0));
  const tickSlots = [0, 6, 12, 18, 23];
  const measure = source === "browser" ? "pageviews" : "document requests";
  return (
    <section className="min-w-0 rounded-xl border border-border bg-card p-5 sm:p-6" aria-labelledby="hourly-report-title">
      <div className="flex items-start justify-between gap-2">
        <h2 id="hourly-report-title" className="text-sm font-medium text-muted-foreground">{measurements[source].label} by hour</h2>
        <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground">
          <ChartNoAxesColumn aria-hidden className="size-3.5 text-brand" /> UTC hours
        </span>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{showHour(report.from)} to {showHour(report.toExclusive)} UTC · Current hour excluded</p>
      {known < 24 && <p className="mt-2 text-sm text-muted-foreground">{known === 0 ? "No hourly measurements are available in this window." : `Partial coverage: ${known} of 24 completed hours have measurements.`}</p>}
      <div className="mt-6 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2" aria-hidden="true">
        <div className="flex h-44 flex-col justify-between pb-0.5 text-right text-xs tabular-nums text-muted-foreground">
          {Array.from(new Set([max, Math.floor(max / 2), 0])).map(tick => <span key={tick}>{number.format(tick)}</span>)}
        </div>
        <div className="relative flex h-44 items-end gap-[2px] sm:gap-1">
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
            {Array.from({ length: 5 }, (_, i) => <div key={i} className="border-t border-border" />)}
          </div>
          {report.points.map(point => {
            const isPartial = isPartialHourlyPoint(point, report.availableFrom);
            return <div key={point.hour} data-hour-state={point.count === null ? "unknown" : isPartial ? "partial" : point.count === 0 ? "zero" : "observed"}
              title={`${showHour(point.hour)} UTC · ${point.count === null ? "No hourly data" : `${number.format(point.count)} ${measure}${isPartial ? " · Partially measured hour" : ""}`}`}
              className={`relative z-10 min-w-0 flex-1 ${point.count === null ? "h-full border-b border-dashed border-muted-foreground/40" : "min-h-0.5 rounded-t"} ${isPartial ? "border border-dashed border-brand" : ""}`}
              style={point.count === null
                ? { backgroundImage: "repeating-linear-gradient(135deg, transparent, transparent 4px, color-mix(in srgb, var(--muted-foreground) 18%, transparent) 5px, transparent 6px)" }
                : {
                  height: `${100 * point.count / max}%`,
                  backgroundImage: isPartial
                    ? "repeating-linear-gradient(135deg, color-mix(in srgb, var(--brand) 64%, transparent), color-mix(in srgb, var(--brand) 64%, transparent) 3px, color-mix(in srgb, var(--brand) 28%, transparent) 3px, color-mix(in srgb, var(--brand) 28%, transparent) 6px)"
                    : "linear-gradient(to top, color-mix(in srgb, var(--brand) 48%, transparent), var(--brand))",
                }} />;
          })}
        </div>
        <div className="col-start-2 flex justify-between gap-1 text-2xs tabular-nums text-muted-foreground">
          {tickSlots.map(index => <span key={index}>{time.format(Date.parse(report.points[index]!.hour))}</span>)}
        </div>
      </div>
      {partial > 0 && <p className="mt-3 text-xs text-muted-foreground">Striped blue bars are partially measured hours. Only their recorded counts are included in the total.</p>}
      {known < 24 && <p className="mt-3 text-xs text-muted-foreground">Gray shaded hours have no hourly data. They are not zero and are not reconstructed from daily totals.</p>}
      <details className="mt-4 text-xs text-muted-foreground">
        <summary className="w-fit cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Hourly values</summary>
        <table className="mt-3 w-full table-fixed text-left">
          <thead><tr className="border-b border-border"><th className="pb-2 font-medium" scope="col">Hour starting (UTC)</th><th className="pb-2 text-right font-medium capitalize" scope="col">{measure}</th></tr></thead>
          <tbody>{report.points.map(point => <tr key={point.hour} className="border-b border-border">
            <td className="py-2"><time dateTime={point.hour}>{showHour(point.hour)}</time></td>
            <td className="py-2 text-right tabular-nums">{point.count === null ? "No hourly data" : number.format(point.count)}{isPartialHourlyPoint(point, report.availableFrom) && <span className="ml-1 text-[11px] text-muted-foreground">(partial)</span>}</td>
          </tr>)}</tbody>
        </table>
      </details>
    </section>
  );
}
