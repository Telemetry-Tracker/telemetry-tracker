import { webAnalyticsRanges, type WebAnalyticsRange } from "./model";
import { measurements, type Measurement } from "./measurement";
import { appendScope, type ScopeSelectors } from "./scope-model";
import { HOURLY_PERIOD } from "./hourly-model";

export function AnalyticsPeriodNav({ source, current, workspace = false, filters }: {
  source: Measurement;
  current?: WebAnalyticsRange | typeof HOURLY_PERIOD;
  workspace?: boolean;
  filters?: ScopeSelectors;
}) {
  const values = [HOURLY_PERIOD, ...webAnalyticsRanges] as const;
  const keepScope = workspace ? "&projectScope=all" : "";
  const filterQuery = filters && appendScope(new URLSearchParams(), filters).toString();
  const keepFilters = filterQuery ? "&" + filterQuery : "";
  const keepSource = source === "browser" ? "&source=browser" : "";
  return <nav aria-label="Web Analytics date range" className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-card p-1">
    {values.map(item => (
      <a key={item} href={`${measurements[source].href}?${item === HOURLY_PERIOD ? `period=${item}` : `days=${item}`}${keepScope}${keepSource}${keepFilters}`}
        aria-current={current === item ? "page" : undefined}
        className={`rounded-md px-2.5 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${current === item ? "bg-brand-soft text-brand" : "text-muted-foreground hover:bg-accent hover:text-foreground"}`}>
        {item === HOURLY_PERIOD ? "Last 24 hours" : `${item} days`}
      </a>
    ))}
  </nav>;
}
