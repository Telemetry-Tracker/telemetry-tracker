import type { Metadata } from "next";
import { PageTitle } from "@/app/components/PageTitle";
import { Button } from "@/app/components/ui/shadcn/button";
import { activeAnalyticsProject, fetchAnalytics } from "../../web-analytics/server";
import { fetchServerCounts } from "../../web-analytics/server/load";
import { WEB_ANALYTICS_PATH, settingsSchema as browserSchema } from "../../web-analytics/model";
import { settingsSchema as serverSchema } from "../../web-analytics/server/model";
import { WebAnalyticsSettingsEditor } from "../../web-analytics/WebAnalyticsSettingsEditor";
import { ServerCountSettingsEditor } from "../../web-analytics/server/Settings";
import { DailyUniqueSettingsEditor } from "../../web-analytics/daily-unique/Settings";
import { loadDailyUniqueSettings } from "../../web-analytics/daily-unique/load";
import { DAILY_UNIQUE_TITLE } from "../../web-analytics/daily-unique/model";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Web Analytics collection settings" };

async function readSettings<T>(get: () => Promise<Response>, schema: { parse(value: unknown): T }) {
  try {
    const response = await get();
    if ([401, 403, 404].includes(response.status)) return { state: "forbidden" } as const;
    if (!response.ok) return { state: "failure" } as const;
    return { state: "ready", settings: schema.parse(await response.json()) } as const;
  } catch { return { state: "failure" } as const; }
}

const unavailableText = {
  forbidden: "You don’t have access to these project settings.",
  failure: "Couldn’t load these settings. Reload to try again.",
  ready: "Only a project owner can change collection settings.",
} as const;

export default async function Page({ searchParams }: { searchParams: Promise<{ project?: string | string[] }> }) {
  const { project: expected } = await searchParams;
  const project = await activeAnalyticsProject().catch(() => null);
  const mismatch = expected !== undefined && expected !== project?.id;
  const [browser, server, dailyUnique] = project && !mismatch ? await Promise.all([
    readSettings(() => fetchAnalytics(project, "settings"), browserSchema),
    readSettings(() => fetchServerCounts(project, "/settings"), serverSchema),
    loadDailyUniqueSettings(project),
  ]) : [];
  return <div className="space-y-4 pb-8">
    <PageTitle title="Web Analytics collection settings" context={project && !mismatch ? project.name : undefined}
      actions={<Button asChild size="sm" variant="outline"><a href={WEB_ANALYTICS_PATH}>Back to Web Analytics</a></Button>} />
    {!project || mismatch ? <p className="rounded-xl border border-border bg-card p-5 text-sm" role="status">
      {mismatch ? "The selected project changed. Open settings again from the correct project’s Web Analytics report." : "Choose an accessible project in the workspace picker to manage collection."}
    </p> : <>
      <p className="text-sm text-muted-foreground">Browser pageviews and server document requests have separate collection settings and route allowlists.</p>
      {browser?.state === "ready" && browser.settings.canManageSettings
        ? <WebAnalyticsSettingsEditor key={`browser-${project.id}`} projectId={project.id} settings={browser.settings} />
        : <Unavailable id="browser-collection" title="Browser collection settings" state={browser?.state ?? "failure"} />}
      {server?.state === "ready" && server.settings.canManageSettings
        ? <ServerCountSettingsEditor key={`server-${project.id}`} projectId={project.id} settings={server.settings} />
        : <Unavailable id="server-collection" title="Server collection settings" state={server?.state ?? "failure"} />}
      {dailyUnique?.state === "ready" ? <DailyUniqueSettingsEditor key={`daily-unique-${project.id}`} projectId={project.id} settings={dailyUnique.settings} />
        : <section id="daily-unique-collection" className="scroll-mt-24 rounded-xl border border-border bg-card p-5">
          <h2 className="text-sm font-semibold">{DAILY_UNIQUE_TITLE}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{dailyUnique?.state === "error" ? "Couldn’t load the setting. Reload to try again." : "Daily visitor estimation is not available for this project."}</p>
        </section>}
    </>}
  </div>;
}

function Unavailable({ id, title, state }: { id: string; title: string; state: keyof typeof unavailableText }) {
  return <section id={id} className="scroll-mt-24 rounded-xl border border-border bg-card p-5">
    <h2 className="text-sm font-semibold">{title}</h2><p className="mt-2 text-sm text-muted-foreground">{unavailableText[state]}</p>
  </section>;
}
