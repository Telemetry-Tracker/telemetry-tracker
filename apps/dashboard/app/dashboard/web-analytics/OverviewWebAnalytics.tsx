import { completeAnalyticsDays, WEB_ANALYTICS_PATH } from "./model";
import { loadWebAnalytics } from "./server";
import { loadServerCounts } from "./server/load";
import { browserReading, serverReading } from "./measurement";
import { MeasurementCards } from "./MeasurementCards";

export async function OverviewWebAnalytics({ projectId, since, until }: { projectId: string; since: string; until: string }) {
  if (!projectId) return null;
  const days = completeAnalyticsDays(since, until);
  const counts = days && await Promise.all([
    loadWebAnalytics(30, days, projectId),
    loadServerCounts(30, days, projectId),
  ]);
  if (counts && counts.every(result => result.state === "forbidden" || result.state === "noProject")) return null;
  return (
    <section aria-labelledby="overview-web-analytics" className="space-y-3 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="overview-web-analytics" className="text-base font-semibold">Web Analytics</h2>
          <p className="mt-1 text-xs text-muted-foreground">{days ? `Project-wide · Full UTC days: ${days.from} to ${days.to}` : "No complete UTC day within this time range."}</p>
        </div>
        <a className="rounded text-sm text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          href={WEB_ANALYTICS_PATH + (days ? "?" + new URLSearchParams(days).toString() : "")}>Open Web Analytics</a>
      </div>
      {counts && <MeasurementCards browser={browserReading(counts[0])} server={serverReading(counts[1])} />}
    </section>
  );
}
