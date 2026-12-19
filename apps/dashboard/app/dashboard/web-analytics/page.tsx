import type { Metadata } from "next";
import Link from "next/link";
import { ChartNoAxesColumn, LockKeyhole, ShieldCheck } from "lucide-react";
import { PageTitle } from "@/app/components/PageTitle";
import { Button } from "@/app/components/ui/shadcn/button";
import {
  parseWebAnalyticsRange, WEB_ANALYTICS_PATH, webAnalyticsRanges, type WebAnalyticsRange,
} from "./model";
import { loadWebAnalytics } from "./server";
import { WebAnalyticsSourceNav } from "./SourceNav";
import { WebAnalyticsReport } from "./WebAnalyticsReport";
import { WebAnalyticsSettingsEditor } from "./WebAnalyticsSettingsEditor";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Web Analytics" };

export default async function WebAnalyticsPage({ searchParams }: {
  searchParams: Promise<{ days?: string | string[] }>;
}) {
  const range = parseWebAnalyticsRange((await searchParams).days);
  const result = await loadWebAnalytics(range);
  const project = "project" in result ? result.project : undefined;
  const settings = "settings" in result ? result.settings : undefined;
  const isFailure = result.state === "failure" || result.state === "reportFailure";

  return (
    <div className="space-y-4 pb-8">
      <PageTitle title="Web Analytics" context={project ? `${project.name} · All websites configured for this project` : "Project-wide website measurement"} actions={
        settings?.enabled ? <AnalyticsRange range={range} /> : undefined
      } />
      <WebAnalyticsSourceNav source="browser" />
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 rounded-xl border border-border bg-card px-4 py-3.5 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:px-5">
        <div className="rounded-lg bg-brand-soft p-2 text-brand"><ShieldCheck aria-hidden className="size-4" /></div>
        <div className="min-w-0">
          <p className="text-sm font-semibold">Privacy-first measurement</p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            Opt-in browser pageviews for allowed routes and UTC days. This report does not include server document requests, users, sessions, or events. No analytics cookies, visitor or session IDs, referrers, full URLs, or IP addresses stored by this module.
          </p>
        </div>
        {settings ? <span className="col-start-2 justify-self-start rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground sm:col-start-3 sm:row-start-1">{settings.retentionDays}-day retention</span> : null}
      </div>
      {result.state === "ready" ? <WebAnalyticsReport report={result.report} /> : null}
      {result.state === "disabled" ? (
        <section className="rounded-xl border border-border bg-card px-6 py-8">
          <ChartNoAxesColumn aria-hidden className="mb-3 size-5 text-brand" />
          <h2 className="text-base font-semibold">Collection is off</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {settings?.canManageSettings ? "Choose your exact website origins and route IDs below to opt in." : "This project isn’t collecting pageviews. Ask a project owner to set up collection."}
          </p>
        </section>
      ) : null}
      {result.state === "noProject" || result.state === "forbidden" ? (
        <section className="rounded-xl border border-border bg-card p-6">
          <LockKeyhole aria-hidden className="mb-3 size-5 text-muted-foreground" />
          <h2 className="font-semibold">{result.state === "noProject" ? "Select a project" : "Project-wide access required"}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{result.state === "noProject" ? "Choose an accessible project in the workspace picker to see its Web Analytics." : "Your access does not include this project’s Web Analytics. Contact a project owner."}</p>
        </section>
      ) : null}
      {isFailure ? (
        <section role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-5">
          <div><h2 className="font-semibold">Unable to load Web Analytics</h2><p className="mt-1 text-sm text-muted-foreground">This doesn’t mean the report has zero pageviews. Try loading it again.</p></div>
          <Button asChild size="sm" variant="outline"><a href={`${WEB_ANALYTICS_PATH}?days=${range}`}>Try again</a></Button>
        </section>
      ) : null}
      {project && settings?.canManageSettings ? <WebAnalyticsSettingsEditor key={project.id} projectId={project.id} settings={settings} /> : null}
      {settings?.enabled && !settings.canManageSettings ? (
        <p className="px-1 text-xs text-muted-foreground"><LockKeyhole aria-hidden className="mr-1 inline size-3" /> Only project owners can change collection settings.</p>
      ) : null}
    </div>
  );
}

function AnalyticsRange({ range }: { range: WebAnalyticsRange }) {
  return (
    <nav aria-label="Web Analytics date range" className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-card p-1">
      {webAnalyticsRanges.map((item) => (
        <Link key={item} href={`${WEB_ANALYTICS_PATH}?days=${item}`} aria-current={range === item ? "page" : undefined}
          className={`rounded-md px-2.5 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${range === item ? "bg-brand-soft text-brand" : "text-muted-foreground hover:bg-accent hover:text-foreground"}`}>
          {item} days
        </Link>
      ))}
    </nav>
  );
}
