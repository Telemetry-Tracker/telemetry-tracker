import type { AnalyticsWindow } from "../model";
import type { activeAnalyticsProject } from "../server";
import { DailyUniqueCard } from "./Card";
import { DailyRows } from "./DailyRows";
import { loadDailyUniqueReport, loadDailyUniqueSettings } from "./load";

type Project = NonNullable<Awaited<ReturnType<typeof activeAnalyticsProject>>>;

export async function DailyUniqueReportCard({ project, window }: { project: Project; window: AnalyticsWindow | null }) {
  const settings = await loadDailyUniqueSettings(project);
  if (settings.state === "forbidden") return null;
  if (settings.state !== "ready" || !settings.settings.available) return <DailyUniqueCard>
    <p className="text-sm text-muted-foreground">{settings.state === "error" ? "This measurement could not be loaded. This does not mean zero." : "This measurement is not available for this project."}</p>
  </DailyUniqueCard>;
  const off = !settings.settings.enabled;
  const result = window ? await loadDailyUniqueReport(project, window) : null;
  return <DailyUniqueCard>
    {off && <p className="text-sm text-muted-foreground">Collection is off. Previously finalized estimates may still be shown.</p>}
    {!result ? <p className="text-sm text-muted-foreground">No complete UTC days in the selected range. Today is never estimated while it is still in progress.</p>
      : result.state !== "ready" ? <p className="text-sm text-muted-foreground">Daily estimates are unavailable. This does not mean zero.</p>
      : <>
        <p className="text-xs text-muted-foreground">{result.report.from} to {result.report.to} (UTC) · Completed days only</p>
        {result.report.days.length ? <DailyRows key={`${result.report.from}:${result.report.to}`} days={result.report.days} />
          : <p className="text-sm text-muted-foreground">No finalized data for these days.</p>}
      </>}
  </DailyUniqueCard>;
}
