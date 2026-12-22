import { useId } from "react";
import { DAILY_UNIQUE_PILOT_PATH, DAILY_UNIQUE_TITLE, dailyUniqueCollectionStatus, dailyUniqueIsActive, dailyUniqueReadinessCopy, type DailyUniqueSettings } from "./model";

export function DailyUniqueSettingsStatus({ settings, projectId }: { settings: DailyUniqueSettings; projectId: string }) {
  const title = useId();
  if (!settings.canManageSettings && settings.readiness === undefined) return null;
  const active = dailyUniqueIsActive(settings);
  const status = dailyUniqueCollectionStatus(settings);

  return <section id="daily-unique-collection" aria-labelledby={title} className="scroll-mt-24 space-y-3 rounded-xl border border-border bg-card p-5">
    <div><h2 id={title} className="text-sm font-semibold">{DAILY_UNIQUE_TITLE}</h2>
      <p className="mt-1 text-sm text-muted-foreground">Requires separate, explicit participation. General daily visitor counting is not enabled. Only project owners can see this test.</p></div>
    <div className="space-y-1">
      <p className="text-sm font-medium">Collection: {status}</p>
      {(active || status === "scheduled") && settings.firstEligibleDay ? <p className="text-xs text-muted-foreground">
        First eligible UTC day: <time dateTime={settings.firstEligibleDay}>{settings.firstEligibleDay}</time>. A first estimate cannot appear until after that day is finalized.
      </p> : active ? <p className="text-xs text-muted-foreground">Estimates are reported only after their UTC day is finalized.</p>
        : <p className="text-xs text-muted-foreground">{dailyUniqueReadinessCopy(settings)}</p>}
    </div>
    <p className="text-xs text-muted-foreground">Read-only here. A deployment switch controls this test.</p>
    <a className="text-sm font-medium underline underline-offset-4" href={DAILY_UNIQUE_PILOT_PATH + "?project=" + encodeURIComponent(projectId)}>Open private pilot results</a>
  </section>;
}
