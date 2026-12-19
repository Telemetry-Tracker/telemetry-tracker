import type { AnalyticsWindow } from "../model";
import type { activeAnalyticsProject } from "../server";
import { DailyUniqueCard } from "./Card";
import { DailyRows } from "./DailyRows";
import { dailyUniqueCollectionStatus } from "./model";
import { loadDailyUniqueReport, loadDailyUniqueSettings } from "./load";

type Project = NonNullable<Awaited<ReturnType<typeof activeAnalyticsProject>>>;

export async function DailyUniqueReportCard({ project, window }: { project: Project; window: AnalyticsWindow | null }) {
  const settings = await loadDailyUniqueSettings(project);
  if (settings.state !== "ready") return null;
  const collection = dailyUniqueCollectionStatus(settings.settings);
  const result = window ? await loadDailyUniqueReport(project, window) : null;
  return <DailyUniqueCard>
    {collection !== "on" && <p className="text-sm text-muted-foreground">Collection is {collection}. Previously finalized estimates may still be shown.</p>}
    {!result ? <p className="text-sm text-muted-foreground">No complete UTC days in the selected range. Today is never estimated while it is still in progress.</p>
      : result.state !== "ready" ? <p className="text-sm text-muted-foreground">Daily estimates are unavailable. This does not mean zero.</p>
      : <>
        <p className="text-xs text-muted-foreground">{result.report.from} to {result.report.to} (UTC) · Completed days only</p>
        {result.report.days.length ? <DailyRows key={`${result.report.from}:${result.report.to}`} days={result.report.days} />
          : <p className="text-sm text-muted-foreground">No finalized data for these days.</p>}
      </>}
  </DailyUniqueCard>;
}
