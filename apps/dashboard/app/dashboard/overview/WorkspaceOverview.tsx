import { PageTitle } from "@/app/components/PageTitle";
import { TimeRangePicker } from "@/app/components/dashboard/TimeRangePicker";
import { effectiveOverviewWindow, type ParsedTimeRange } from "@/lib/time-range";
import { projectScopeHref, WORKSPACE_OVERVIEW_PATH } from "@/lib/dashboard-project-scope";
import { completeAnalyticsDays, WEB_ANALYTICS_PATH } from "../web-analytics/model";
import { MeasurementCards } from "../web-analytics/MeasurementCards";
import { loadWorkspaceWebAnalytics } from "../web-analytics/workspace";
import { WorkspaceProjectLinks } from "./WorkspaceProjectLinks";

export async function WorkspaceOverview({ range, params }: { range: ParsedTimeRange; params: Record<string, string> }) {
  const now = new Date();
  const bounds = effectiveOverviewWindow(range);
  const complete = completeAnalyticsDays(bounds.gte.toISOString(), bounds.lte.toISOString(), now);
  const today = now.toISOString().slice(0, 10);
  const reportWindow = complete ?? { from: today, to: today };
  const result = await loadWorkspaceWebAnalytics(reportWindow);
  const workspace = "workspace" in result ? result.workspace : undefined;
  const report = result.state === "ready" ? result.report : undefined;
  const individual = projectScopeHref(WORKSPACE_OVERVIEW_PATH, new URLSearchParams(params), false);
  return <div className="space-y-4">
    <PageTitle title="Overview" context={workspace ? `${workspace.name} · All projects` : "All projects in this workspace"} actions={
      <TimeRangePicker path={WORKSPACE_OVERVIEW_PATH} currentParams={params} includeAll align="right"
        range={{ key:range.key,label:range.label,shortLabel:range.shortLabel,gte:range.gte.toISOString(),lte:range.lte.toISOString() }} />
    } />
    <section aria-labelledby="workspace-overview-analytics" className="space-y-3 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h2 id="workspace-overview-analytics" className="text-base font-semibold">Web Analytics</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {complete ? `Full UTC days: ${complete.from} to ${complete.to}` : "Today (UTC, so far). Shown instead of the selected time range, which contains no complete UTC day."}
          </p>
        </div>
        <a className="text-sm text-brand hover:underline" href={projectScopeHref(WEB_ANALYTICS_PATH, new URLSearchParams(reportWindow), true)}>Open Web Analytics</a>
      </div>
      {report ? <MeasurementCards browser={{value:report.browser.totalPageviews}} server={{value:report.server.totals.documentRequests}} />
        : <p className="text-sm text-muted-foreground" role={result.state === "failure" ? "alert" : undefined}>
          {result.state === "noWorkspace" ? "Select an accessible workspace." : result.state === "forbidden" ? "Workspace Web Analytics access required." : "Workspace Web Analytics is unavailable. This does not mean zero."}
        </p>}
    </section>
    <section aria-labelledby="workspace-overview-projects" className="space-y-2 rounded-xl border border-border bg-card p-4 sm:p-5">
      <h2 id="workspace-overview-projects" className="text-base font-semibold">Projects in this workspace</h2>
      <p className="text-sm text-muted-foreground">Select one project to see its apps, environments, errors, users and sessions. These project metrics are not combined here.</p>
      {workspace?.projects.length ? <WorkspaceProjectLinks organizationId={workspace.id} projects={workspace.projects} individualHref={individual} />
        : <p className="text-sm text-muted-foreground">No accessible projects to display.</p>}
    </section>
  </div>;
}
