import type { ReactNode } from "react";
import { DAILY_UNIQUE_THRESHOLD_EXPLANATION, DAILY_UNIQUE_TITLE } from "./model";

export function DailyUniqueCard({ children }: { children: ReactNode }) {
  return <section aria-label={DAILY_UNIQUE_TITLE} className="space-y-3 rounded-xl border border-border bg-card p-4 sm:p-5">
    <div><h2 className="text-sm font-semibold">{DAILY_UNIQUE_TITLE}</h2>
      <p className="mt-1 text-xs text-muted-foreground">An estimate from consenting visitors only, separate from pageviews and server document requests. Estimates are for individual UTC days, not a total across days or projects. {DAILY_UNIQUE_THRESHOLD_EXPLANATION}</p></div>
    {children}
  </section>;
}
