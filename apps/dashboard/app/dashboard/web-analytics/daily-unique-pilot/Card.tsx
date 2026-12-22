import type { ReactNode } from "react";
import { DAILY_UNIQUE_TITLE } from "./model";

export function DailyUniqueCard({ children }: { children: ReactNode }) {
  return <section aria-label={DAILY_UNIQUE_TITLE} className="space-y-3 rounded-xl border border-border bg-card p-4 sm:p-5">
    <div><h2 className="text-sm font-semibold">{DAILY_UNIQUE_TITLE}</h2>
      <p className="mt-1 text-xs font-medium text-muted-foreground">Private · Project owners only</p>
      <p className="mt-1 text-xs text-muted-foreground">Only visits enrolled for this private test appear here. These results are not added to browser pageviews, server requests, or any general analytics.</p></div>
    {children}
  </section>;
}
