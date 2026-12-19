import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/app/components/PageTitle";
import { parseWebAnalyticsRange, webAnalyticsRanges } from "../model";
import { WebAnalyticsSourceNav } from "../SourceNav";
import { loadServerCounts } from "./load";
import { SERVER_COUNTS_PATH, type ServerCountReport } from "./model";
import { ServerCountSettingsEditor } from "./Settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Server document requests" };
const number = new Intl.NumberFormat("en-US");

export default async function ServerCountPage({ searchParams }: { searchParams: Promise<{ days?: string | string[] }> }) {
  const range = parseWebAnalyticsRange((await searchParams).days);
  const result = await loadServerCounts(range);
  const project = "project" in result ? result.project : undefined;
  const settings = "settings" in result ? result.settings : undefined;
  return (
    <div className="space-y-4 pb-8">
      <PageTitle title="Server document requests" context={project ? `${project.name} · Server-side Web Analytics` : "Server-side Web Analytics"} />
      <WebAnalyticsSourceNav source="server" />
      <section aria-label="About this metric" className="rounded-xl border border-border bg-card p-5">
        <p className="font-semibold">Requests counted by your server</p>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">Daily aggregates for allowed route IDs, retained for 90 days. These are HTTP document requests, not browser pageviews, users, sessions, events, or unique visitors. The server may miss responses served from CDN cache and can count bots or document prefetch. Coverage depends on your upstream counting setup.</p>
      </section>
      {settings && !settings.available && <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold">Server collection unavailable on this installation</h2>
        <p className="mt-1 text-sm text-muted-foreground">No new counts are accepted. You can still read retained counts and revoke an existing credential.</p>
      </section>}
      {settings && !settings.enabled && <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold">Server collection is off</h2>
        <p className="mt-1 text-sm text-muted-foreground">{settings.canManageSettings ? "Configure the server allowlist and dedicated credential below before enabling collection." : "Ask an owner to configure server collection."} Previously collected counts remain until they expire.</p>
      </section>}
      {result.state === "ready" && <>
        <nav aria-label="Server document request date range" className="flex flex-wrap gap-1 rounded-lg border border-border bg-card p-1">
          {webAnalyticsRanges.map((item) => <Link key={item} href={`${SERVER_COUNTS_PATH}?days=${item}`} aria-current={range === item ? "page" : undefined}
            className={`rounded px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${range === item ? "bg-brand-soft text-brand" : "text-muted-foreground hover:bg-accent"}`}>{item} days</Link>)}
        </nav>
        <ServerCountReportCard report={result.report} />
      </>}
      {(result.state === "noProject" || result.state === "forbidden") && <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold">{result.state === "noProject" ? "Select a project" : "Project-wide access required"}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{result.state === "noProject" ? "Choose an accessible project in the workspace picker." : "Contact an owner if you need access to this project’s server counts."}</p>
      </section>}
      {(result.state === "failure" || result.state === "reportFailure") && <section role="alert" className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold">Unable to load server document requests</h2>
        <p className="mt-1 text-sm text-muted-foreground">This doesn’t mean the report has zero requests. <Link className="underline" href={`${SERVER_COUNTS_PATH}?days=${range}`}>Try again</Link>.</p>
      </section>}
      {project && settings?.canManageSettings && <ServerCountSettingsEditor key={project.id} projectId={project.id} settings={settings} />}
    </div>
  );
}

function ServerCountReportCard({ report }: { report: ServerCountReport }) {
  return (
    <section aria-labelledby="server-document-counts" className="rounded-xl border border-border bg-card p-5">
      <h2 id="server-document-counts" className="text-base font-semibold">HTTP document requests</h2>
      <p className="mt-2 text-4xl font-semibold tabular-nums">{number.format(report.totals.documentRequests)}</p>
      <p className="mt-1 text-xs text-muted-foreground">{report.from} to {report.to} (UTC)</p>
      {report.totals.documentRequests === 0 ? <p className="mt-4 text-sm text-muted-foreground">No server document requests measured in this range.</p> : (
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <details>
            <summary className="cursor-pointer text-sm font-medium">Daily server counts</summary>
            <table className="mt-3 w-full table-fixed text-left text-sm">
              <thead><tr className="border-b border-border"><th scope="col" className="pb-2">Date (UTC)</th><th scope="col" className="pb-2 text-right">Requests</th></tr></thead>
              <tbody>{report.daily.map(({ day, documentRequests }) => <tr key={day} className="border-b border-border"><td className="py-2"><time dateTime={day}>{day}</time></td><td className="py-2 text-right tabular-nums">{number.format(documentRequests)}</td></tr>)}</tbody>
            </table>
          </details>
          <div>
            <h3 className="text-sm font-medium">Server counts by route</h3>
            <ul className="mt-2 space-y-2">{[...report.routes].filter((route) => route.documentRequests > 0).sort((a, b) => b.documentRequests - a.documentRequests || a.label.localeCompare(b.label)).map((route) => (
              <li key={route.id} className="flex min-w-0 justify-between gap-2 border-b border-border pb-2 text-sm"><span className="break-all">{route.label}<span className="block text-xs text-muted-foreground">{route.category}</span></span><span className="tabular-nums">{number.format(route.documentRequests)}</span></li>
            ))}</ul>
          </div>
        </div>
      )}
    </section>
  );
}
