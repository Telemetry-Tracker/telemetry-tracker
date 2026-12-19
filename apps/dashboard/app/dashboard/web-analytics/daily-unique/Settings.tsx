import { useId } from "react";
import { DAILY_UNIQUE_TITLE, dailyUniqueCollectionStatus, dailyUniqueIsActive, dailyUniqueReadinessCopy, type DailyUniqueSettings } from "./model";

export function DailyUniqueSettingsStatus({ settings }: { settings: DailyUniqueSettings }) {
  const title = useId();
  if (!settings.canManageSettings && settings.readiness === undefined) return null;
  const active = dailyUniqueIsActive(settings);
  const status = dailyUniqueCollectionStatus(settings);

  return <section id="daily-unique-collection" aria-labelledby={title} className="scroll-mt-24 space-y-3 rounded-xl border border-border bg-card p-5">
    <div><h2 id={title} className="text-sm font-semibold">{DAILY_UNIQUE_TITLE}</h2>
      <p className="mt-1 text-sm text-muted-foreground">Separate from browser pageviews and server document requests. Only project owners can see finalized estimates. Incomplete dates and dates with no data are shown separately from a finalized zero.</p></div>
    <div className="space-y-1">
      <p className="text-sm font-medium">Collection: {status}</p>
      {(active || status === "scheduled") && settings.firstEligibleDay ? <p className="text-xs text-muted-foreground">
        First eligible UTC day: <time dateTime={settings.firstEligibleDay}>{settings.firstEligibleDay}</time>. A first estimate cannot appear until after that day is finalized.
      </p> : active ? <p className="text-xs text-muted-foreground">Estimates are reported only after their UTC day is finalized.</p>
        : <p className="text-xs text-muted-foreground">{dailyUniqueReadinessCopy(settings)}</p>}
    </div>
    <p className="text-xs text-muted-foreground">Read-only here. Deployment configuration determines whether collection can run.</p>
  </section>;
}
