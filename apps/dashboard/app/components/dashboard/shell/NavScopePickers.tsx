"use client";

import { useId } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { hasAllProjectsQuery, isWebAnalyticsScopePath } from "@/lib/dashboard-project-scope";
import { showsDashboardAppEnv } from "@/lib/dashboard-filter-toolbar";
import { TopNavAppSwitcher } from "./TopNavAppSwitcher";
import { TopNavOrgSwitcher } from "./TopNavOrgSwitcher";
import { TopNavProjectSwitcher } from "./TopNavProjectSwitcher";
import { DashboardEnvSelector } from "./DashboardEnvSelector";
import { NavPickerLabel, NavPickerTrigger } from "./shell-primitives";
import type { OrgOption, ProjectOption } from "@/lib/dashboard-workspace-types";
import type { AppNavSummary } from "@/lib/app-nav-summary-types";
import type { ProjectNavSummary } from "@/lib/project-nav-summary-types";
import { WebAnalyticsScopePickers, useWebAnalyticsScopeOptions } from "./WebAnalyticsScopePickers";

export function NavScopePickers({
  organizations,
  currentOrganizationId,
  projects,
  currentProjectId,
  environments,
  apps,
  projectNavSummaries,
  appNavSummaries,
  variant = "header",
}: {
  organizations: OrgOption[];
  currentOrganizationId: string | null;
  projects: ProjectOption[];
  currentProjectId: string;
  environments: string[];
  apps: string[];
  projectNavSummaries: Record<string, ProjectNavSummary>;
  appNavSummaries: Record<string, AppNavSummary>;
  variant?: "sidebar" | "header";
}) {
  const pathname = usePathname() ?? "";
  const search = useSearchParams();
  const inactiveDescriptionId = useId();
  const workspaceName = organizations.find(org => org.id === currentOrganizationId)?.name;
  const analyticsOptions = useWebAnalyticsScopeOptions(pathname, search, currentProjectId, variant === "header");
  if (analyticsOptions && (analyticsOptions.browser.length || analyticsOptions.server.length)) {
    return <WebAnalyticsScopePickers path={pathname} search={search} options={analyticsOptions} />;
  }

  if (variant === "sidebar") {
    return (
      <div className="flex flex-col gap-1.5">
        <TopNavOrgSwitcher
          organizations={organizations}
          currentOrganizationId={currentOrganizationId}
          triggerClassName="w-full max-w-none"
        />
        <TopNavProjectSwitcher
          projects={projects}
          currentOrganizationId={currentOrganizationId}
          currentProjectId={currentProjectId}
          projectNavSummaries={projectNavSummaries}
          workspaceName={workspaceName}
          triggerClassName="w-full max-w-none"
        />
      </div>
    );
  }

  if (!currentProjectId || !showsDashboardAppEnv(pathname, search)) {
    const allProjects = hasAllProjectsQuery(pathname, search);
    const analytics = isWebAnalyticsScopePath(pathname);
    const scope = allProjects ? "Workspace-wide" : analytics ? "Project-wide" : !currentProjectId ? "No project" : "Not used here";
    const description = analytics || allProjects
      ? `${scope}: App and Env do not filter this report.`
      : !currentProjectId ? "Choose a project to use App and Env on supported pages." : "App and Env do not apply on this page.";
    return (
      <div className="flex w-max items-center gap-1.5" title={description}>
        <NavPickerTrigger aria-label="App" aria-describedby={inactiveDescriptionId} disabled className="cursor-default opacity-60">
          <NavPickerLabel>App</NavPickerLabel><span className="text-xs">All</span>
        </NavPickerTrigger>
        <NavPickerTrigger aria-label="Environment" aria-describedby={inactiveDescriptionId} disabled className="cursor-default opacity-60">
          <NavPickerLabel>Env</NavPickerLabel><span className="text-xs">All</span>
        </NavPickerTrigger>
        <span className="whitespace-nowrap px-0.5 text-[10px] text-muted-foreground sm:text-xs">{scope}</span>
        <span id={inactiveDescriptionId} className="sr-only">{description}</span>
      </div>
    );
  }

  return (
    <div className="flex w-max items-center gap-1.5 sm:w-auto sm:min-w-0">
      <TopNavAppSwitcher apps={apps} projectId={currentProjectId}
        appNavSummaries={appNavSummaries} projectNavSummaries={projectNavSummaries} />
      <DashboardEnvSelector environments={environments} />
    </div>
  );
}
