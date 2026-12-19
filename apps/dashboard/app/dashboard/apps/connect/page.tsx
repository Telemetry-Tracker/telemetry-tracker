import { headers } from "next/headers";
import { getDashboardSessionContext } from "@/lib/dashboard-capabilities";
import { HOSTED_API_URL, HOSTED_DASHBOARD_URL } from "@/lib/hosted-cloud";
import Link from "next/link";
import { redirect } from "next/navigation";
import { fetchDashboardBootstrap } from "@/lib/dashboard-bootstrap-server";
import { getDashboardWorkspaceForRequest } from "@/lib/dashboard-workspace-request";
import { SettingsPageHeader } from "@/app/components/dashboard/settings/SettingsPageHeader";
import { ErrorState } from "@/app/components/ErrorState";
import { dashboardApiFetch } from "@/lib/dashboard-api";
import { ConnectApplicationClient } from "./ConnectApplicationClient";
import type { ProjectAppDto } from "@/app/dashboard/actions";

export const dynamic = "force-dynamic";

type AppsResponse = {
  apps: ProjectAppDto[];
};

type KeysResponse = {
  keys: {
    publicId: string;
    name: string | null;
    allowedApp?: string | null;
    revokedAt: string | null;
    expiresAt?: string | null;
    sourceMapUpload?: boolean;
  }[];
};

type ConnectKeyRow = {
  publicId: string;
  name: string | null;
  allowedApp: string | null;
  revokedAt: string | null;
};

async function load(): Promise<
  | {
      ok: true;
      apps: ProjectAppDto[];
      keys: ConnectKeyRow[];
    }
  | { ok: false; message: string }
> {
  const [appsRes, keysRes] = await Promise.all([
    dashboardApiFetch("/api/project/apps"),
    dashboardApiFetch("/api/project/api-keys"),
  ]);
  if (!appsRes.ok) {
    const t = await appsRes.text();
    return { ok: false, message: `Could not load apps (${appsRes.status}): ${t.slice(0, 200)}` };
  }
  if (!keysRes.ok) {
    const t = await keysRes.text();
    return { ok: false, message: `Could not load keys (${keysRes.status}): ${t.slice(0, 200)}` };
  }
  const appsData = (await appsRes.json()) as AppsResponse;
  const keysData = (await keysRes.json()) as KeysResponse;
  return {
    ok: true,
    apps: appsData.apps ?? [],
    keys: (keysData.keys ?? []).filter((key) =>
      !key.sourceMapUpload && (!key.expiresAt || Date.parse(key.expiresAt) > Date.now())
    ).map((k) => ({
      publicId: k.publicId,
      name: k.name,
      allowedApp: k.allowedApp ?? null,
      revokedAt: k.revokedAt,
    })),
  };
}

export default async function ConnectApplicationPage({
  searchParams,
}: {
  searchParams: Promise<{ app?: string; view?: string; onboarding?: string }>;
}) {
  const [params, bootstrap, workspace] = await Promise.all([
    searchParams,
    fetchDashboardBootstrap(),
    getDashboardWorkspaceForRequest(),
  ]);
  if (bootstrap && !workspace.effectiveProjectId) redirect("/dashboard/settings/organization");
  const resumeApp = typeof params.app === "string" ? params.app.trim() : null;
  const viewOnly = params.view === "1" || params.view === "true";
  const [loaded, session, requestHeaders] = await Promise.all([
    load(),
    getDashboardSessionContext(workspace.effectiveProjectId, workspace.resolvedOrgId ?? undefined),
    headers(),
  ]);
  const publicIngestUrl = process.env.CHECKIN_PUBLIC_BASE_URL?.trim().replace(/\/+$/, "");
  const hosted = requestHeaders.get("host") === new URL(HOSTED_DASHBOARD_URL).host;
  const ingestUrl = hosted ? HOSTED_API_URL : publicIngestUrl || "https://your-public-api.example";

  if (!loaded.ok) {
    return (
      <>
        <SettingsPageHeader
          title="Connect application"
          description="Register an SDK app on this project, create a key, and verify your first event."
        />
        <ErrorState message={loaded.message} />
      </>
    );
  }

  return (
    <>
      {params.onboarding === "1" && !viewOnly ? (
        <p aria-label="Setup progress" className="mb-3 text-sm text-muted-foreground">
          <strong className="text-foreground">Step 3 of 3</strong> · Organization → Project → Connect app
        </p>
      ) : null}
      <SettingsPageHeader
        title="Connect application"
        description={params.onboarding === "1"
          ? "Choose an SDK to send your first event."
          : "Projects hold telemetry. Applications are SDK app labels inside a project. API keys authenticate ingest (optionally scoped to one app)."}
      />
      <p className="mb-6 -mt-4 text-sm text-muted-foreground">
        <Link href="/dashboard/settings/keys" className="text-brand hover:underline">
          Manage API keys
        </Link>
        {" · "}
        <Link href="/docs/sdk" className="text-brand hover:underline">
          SDK docs
        </Link>
      </p>
      <ConnectApplicationClient
        key={JSON.stringify([workspace.effectiveProjectId, resumeApp, viewOnly])}
        projectId={workspace.effectiveProjectId}
        onboarding={params.onboarding === "1"}
        suggestedName={workspace.projects.find((p) => p.id === workspace.effectiveProjectId)?.name ?? ""}
        initialApps={loaded.apps}
        initialKeys={loaded.keys}
        resumeApp={resumeApp}
        viewOnly={viewOnly}
        canCreate={session?.canCreateApiKey === true}
        ingestUrl={ingestUrl}
      />
    </>
  );
}
