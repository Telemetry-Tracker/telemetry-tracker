import { ScopedAnalyticsDashboard } from "./ScopedAnalyticsDashboard";
import { analyticsScopeQuery } from "./scope-model";
import { ChartNoAxesColumn, LockKeyhole, ShieldCheck } from "lucide-react";
import { PageTitle } from "@/app/components/PageTitle";
import { isAllProjects } from "@/lib/dashboard-project-scope";
import { HourlyWebAnalyticsDashboard } from "./HourlyWebAnalyticsDashboard";
import { AnalyticsPeriodNav } from "./AnalyticsPeriodNav";
import { HOURLY_PERIOD } from "./hourly-model";
import { WorkspaceWebAnalyticsDashboard } from "./WorkspaceWebAnalyticsDashboard";
import { Button } from "@/app/components/ui/shadcn/button";
import {
  explicitAnalyticsDays, parseWebAnalyticsRange, webAnalyticsWindow, type AnalyticsQuery,
} from "./model";
import { loadWebAnalytics } from "./server";
import { loadServerCounts } from "./server/load";
import { WebAnalyticsReport } from "./WebAnalyticsReport";
import { CollectionStatus } from "./CollectionStatus";
import { MeasurementCards } from "./MeasurementCards";
import { browserReading, measurements, serverChart, serverReading, type Measurement } from "./measurement";

export default async function WebAnalyticsDashboard({ query, initialSource }: {
  query: AnalyticsQuery; initialSource?: Measurement;
}) {
  const scoped = analyticsScopeQuery(query);
  if (scoped.state !== "all" && (scoped.state === "invalid" || isAllProjects(query.projectScope))) {
    const source = initialSource ?? "browser";
    const params = new URLSearchParams();
    if (isAllProjects(query.projectScope)) params.set("projectScope", "all");
    if (query.period === HOURLY_PERIOD) params.set("period", HOURLY_PERIOD);
    else if (typeof query.days === "string") params.set("days", query.days);
    return <div className="space-y-4">
      <PageTitle title="Web Analytics" />
      <section role="alert" className="rounded-xl border border-border bg-card p-5">
        <p>{scoped.state === "invalid" ? "App or Env filter is invalid." : "App and Env filters require a single project."} No project-wide totals are shown in place of a filtered report.</p>
        <a className="mt-2 inline-block text-sm text-brand hover:underline" href={`${measurements[source].href}?${params}`}>Clear App and Env filters</a>
      </section>
    </div>;
  }
  if (scoped.state === "scoped") return ScopedAnalyticsDashboard({ query, selectors:scoped.selectors, initialSource });
  if (isAllProjects(query.projectScope)) return WorkspaceWebAnalyticsDashboard({ query, initialSource });
  if (query.period === HOURLY_PERIOD) return HourlyWebAnalyticsDashboard({ query, initialSource });
  const range = parseWebAnalyticsRange(query.days);
  const window = explicitAnalyticsDays(query);
  const reportWindow = window ?? webAnalyticsWindow(range);
  const [browser, server] = await Promise.all([
    loadWebAnalytics(range, reportWindow),
    loadServerCounts(range, reportWindow),
  ]);
  const project = ("project" in browser ? browser.project : undefined) ?? ("project" in server ? server.project : undefined);
  const browserSettings = "settings" in browser ? browser.settings : undefined;
  const serverSettings = "settings" in server ? server.settings : undefined;
  const source = initialSource ?? (query.source === "browser" ? "browser" :
    ((browser.state !== "ready" || !browser.report.totalPageviews) &&
      server.state === "ready" && server.report.totals.documentRequests > 0) ? "server" : "browser");
  const result = source === "browser" ? browser : server;
  const forbidden = browser.state === "forbidden" && server.state === "forbidden";
  const noProject = browser.state === "noProject" && server.state === "noProject";
  const params = new URLSearchParams(window ?? { days: String(range) });
  const selectedHref = measurements[source].href + "?" + params.toString() + (source === "browser" ? "&source=browser" : "");
  const report = source === "browser"
    ? browser.state === "ready" ? browser.report : undefined
    : server.state === "ready" ? serverChart(server.report) : undefined;

  return (
    <div className="space-y-4 pb-8">
      <PageTitle title="Web Analytics" context={project ? `${project.name} · All websites configured for this project` : "Project-wide website measurement"} actions={
        project && !forbidden ? <AnalyticsPeriodNav source={source} current={window ? undefined : range} /> : undefined
      } />
      {!noProject && !forbidden && <>
        {window && <p className="pl-1 text-xs text-muted-foreground">Overview range: {window.from} to {window.to} (UTC)</p>}
        <MeasurementCards browser={browserReading(browser)} server={serverReading(server)} selected={source}
          query={`?${params.toString()}`} />
      </>}
      {report && <WebAnalyticsReport report={report} server={source === "server"} />}
      {result.state === "disabled" && (
        <section className="rounded-xl border border-border bg-card px-6 py-8">
          <ChartNoAxesColumn aria-hidden className="mb-3 size-5 text-brand" />
          <h2 className="text-base font-semibold">Browser collection is off</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {browserSettings?.canManageSettings ? "Choose your exact website origins and route IDs in collection settings." : "This project isn’t collecting browser pageviews. Ask a project owner to set up collection."}
          </p>
        </section>
      )}
      {(noProject || forbidden) && (
        <section className="rounded-xl border border-border bg-card p-6">
          <LockKeyhole aria-hidden className="mb-3 size-5 text-muted-foreground" />
          <h2 className="font-semibold">{noProject ? "Select a project" : "Project-wide access required"}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{noProject ? "Choose an accessible project in the workspace picker to see its Web Analytics." : "Your access does not include this project’s Web Analytics. Contact a project owner."}</p>
        </section>
      )}
      {!noProject && !forbidden && !report && ["failure", "reportFailure", "forbidden", "noProject"].includes(result.state) && (
        <section role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-5">
          <div><h2 className="font-semibold">Unable to load {measurements[source].label.toLowerCase()}</h2>
            <p className="mt-1 text-sm text-muted-foreground">An unavailable report does not mean zero.</p></div>
          <Button asChild size="sm" variant="outline"><a href={selectedHref}>Try again</a></Button>
        </section>
      )}
      <details className="rounded-xl border border-border bg-card px-4 py-3.5 sm:px-5">
        <summary className="cursor-pointer rounded text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ShieldCheck aria-hidden className="mr-2 inline size-4 text-brand" /> How these measurements work
        </summary>
        <div className="mt-3 space-y-2 text-xs leading-relaxed text-muted-foreground">
          <p>Consented browser pageviews are opt-in views from allowed website origins and routes.</p>
          <p>Server document requests count eligible HTML responses seen by your server. They can include bots or document prefetch and miss cache hits or browser-only navigation.</p>
          <p>These are separate measurements, never added together. Neither counts people, sessions, or unique visitors. Daily aggregates are retained for 90 days.</p>
        </div>
      </details>
      {project && !forbidden && <CollectionStatus projectId={project.id} source={source} browser={browserSettings} server={serverSettings} />}
    </div>
  );
}
