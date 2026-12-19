import { PageTitle } from "@/app/components/PageTitle";
import { ALL_PROJECTS, PROJECT_SCOPE_QUERY } from "@/lib/dashboard-project-scope";
import { explicitAnalyticsDays, parseWebAnalyticsRange, webAnalyticsWindow, type AnalyticsQuery } from "./model";
import { activeAnalyticsWorkspace, loadWorkspaceWebAnalytics, workspaceChart } from "./workspace";
import { WebAnalyticsReport } from "./WebAnalyticsReport";
import { MeasurementCards } from "./MeasurementCards";
import { AnalyticsPeriodNav } from "./AnalyticsPeriodNav";
import { HOURLY_PERIOD } from "./hourly-model";
import { type Measurement } from "./measurement";

export async function WorkspaceWebAnalyticsDashboard({ query, initialSource }: { query: AnalyticsQuery; initialSource?: Measurement }) {
  if (query.period === HOURLY_PERIOD) {
    const workspace = await activeAnalyticsWorkspace().catch(() => null);
    return <div className="space-y-4 pb-8">
      <PageTitle title="Web Analytics" context={workspace ? `${workspace.name} · All projects` : "All projects in this workspace"}
        actions={<AnalyticsPeriodNav source={initialSource ?? "browser"} current={HOURLY_PERIOD} workspace />} />
      <p className="rounded-xl border border-border bg-card p-5">Hourly Web Analytics is not available for All projects. Select a single project to see its last 24 completed hours, or choose a daily range for workspace totals.</p>
    </div>;
  }
  const range = parseWebAnalyticsRange(query.days);
  const explicit = explicitAnalyticsDays(query);
  const result = await loadWorkspaceWebAnalytics(explicit ?? webAnalyticsWindow(range));
  const workspace = "workspace" in result ? result.workspace : undefined;
  const report = result.state === "ready" ? result.report : undefined;
  const params = new URLSearchParams(explicit ?? { days: String(range) });
  params.set(PROJECT_SCOPE_QUERY, ALL_PROJECTS);
  const source = initialSource ?? (query.source === "browser" || (report?.browser.totalPageviews ?? 0) > 0 ||
    !report?.server.totals.documentRequests ? "browser" : "server");

  return <div className="space-y-4 pb-8">
    <PageTitle title="Web Analytics" context={workspace ? `${workspace.name} · All projects` : "All projects in this workspace"} actions={
      workspace && <AnalyticsPeriodNav source={source} current={explicit ? undefined : range} workspace />
    } />
    {result.state === "noWorkspace" && <p className="rounded-xl border border-border bg-card p-5">Select a workspace to see its projects.</p>}
    {result.state === "forbidden" && <p className="rounded-xl border border-border bg-card p-5">Workspace Web Analytics access required.</p>}
    {result.state === "failure" && <p role="alert" className="rounded-xl border border-border bg-card p-5">Workspace Web Analytics is unavailable. This does not mean zero.</p>}
    {report && (report.projectCount === 0 ? <p className="rounded-xl border border-border bg-card p-5">There are no accessible projects in this workspace.</p> : <>
      <p className="pl-1 text-xs text-muted-foreground">{report.projectCount} accessible {report.projectCount === 1 ? "project" : "projects"} · {report.from} to {report.to} (UTC)</p>
      <MeasurementCards selected={source} query={`?${params}`}
        browser={{value:report.browser.totalPageviews,note:`Collection enabled in ${report.browser.enabledProjects} projects`}}
        server={{value:report.server.totals.documentRequests,note:`Collection enabled in ${report.server.enabledProjects} projects`}} />
      <WebAnalyticsReport report={workspaceChart(report, source)} server={source === "server"} workspace />
      <p className="pl-1 text-xs text-muted-foreground">Select one project above to manage its analytics settings. Browser and server counts are never added together.</p>
    </>)}
  </div>;
}
