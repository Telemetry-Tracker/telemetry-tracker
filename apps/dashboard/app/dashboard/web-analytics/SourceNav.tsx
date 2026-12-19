import Link from "next/link";
import { WEB_ANALYTICS_PATH } from "./model";
import { SERVER_COUNTS_PATH } from "./server/model";

export function WebAnalyticsSourceNav({ source }: { source: "browser" | "server" }) {
  return (
    <nav aria-label="Web Analytics measurement source" className="flex flex-wrap gap-1 self-start rounded-lg border border-border bg-card p-1">
      {([
        ["browser", WEB_ANALYTICS_PATH, "Browser pageviews"],
        ["server", SERVER_COUNTS_PATH, "Server document requests"],
      ] as const).map(([id, href, label]) => (
        <Link key={id} href={href} aria-current={source === id ? "page" : undefined}
          className={`rounded-md px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${source === id ? "bg-brand-soft font-semibold text-brand" : "text-muted-foreground hover:bg-accent hover:text-foreground"}`}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
