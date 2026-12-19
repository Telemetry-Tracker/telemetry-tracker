import { fetchDashboardNavScope } from "@/lib/dashboard-workspace-request";
import type { WebAnalyticsSettings } from "../../../web-analytics/model";
import type { ServerCountSettings } from "../../../web-analytics/server/model";
import type { activeAnalyticsProject } from "../../../web-analytics/server";
import { ScopeMappingsEditor } from "./Editor";
import { loadScopeMappings } from "./load";

type Project = NonNullable<Awaited<ReturnType<typeof activeAnalyticsProject>>>;
type SettingsResult<T> = { state: "ready"; settings: T } | { state: "forbidden" | "failure" };

export async function ScopeSettingsPanel({ project, browser, server }: {
  project: Project; browser?: SettingsResult<WebAnalyticsSettings>; server?: SettingsResult<ServerCountSettings>;
}) {
  const owner = (browser?.state === "ready" && browser.settings.canManageSettings) ||
    (server?.state === "ready" && server.settings.canManageSettings);
  if (!owner) return null;
  if (browser?.state !== "ready" || server?.state !== "ready") return <Unavailable />;
  const [scope, labels] = await Promise.all([
    loadScopeMappings(project),
    fetchDashboardNavScope(project.id, project.organizationId).catch(() => ({ apps: [], environments: [] })),
  ]);
  if (scope.state === "forbidden") return null;
  if (scope.state !== "ready") return <Unavailable notInstalled={scope.state === "unavailable"} />;
  const suggestions = {
    apps: [...new Set(labels.apps.filter((value) => typeof value === "string"))].slice(0, 100),
    environments: [...new Set(labels.environments.filter((value) => typeof value === "string"))].slice(0, 100),
  };
  return <ScopeMappingsEditor key={`scope-${project.id}`} projectId={project.id} mappings={scope.mappings} suggestions={suggestions}
    choices={{ browser: Object.fromEntries(browser.settings.allowedOrigins.map((value) => [value, value])),
      server: Object.fromEntries(server.settings.routes.map(({ id, label }) => [id, label])) }} />;
}

function Unavailable({ notInstalled = false }: { notInstalled?: boolean }) {
  return <section id="scope-mappings" className="scroll-mt-24 rounded-xl border border-border bg-card p-5">
    <h2 className="text-sm font-semibold">App and Environment mappings</h2>
    <p className="mt-1 text-xs text-muted-foreground">{notInstalled
      ? "App and Environment mappings aren’t available on this installation yet."
      : "Could not load the current source lists or mappings. Reload to try again."}</p>
  </section>;
}
