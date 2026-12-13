import Link from "next/link";
import { dashboardApiFetch } from "@/lib/dashboard-api";
import { SettingsPageHeader } from "@/app/components/dashboard/settings/SettingsPageHeader";
import { AgentTokensClient, type AgentTokensData } from "./AgentTokensClient";
export const dynamic = "force-dynamic";
export default async function AgentAccessPage() {
  const response = await dashboardApiFetch("/api/project/agent-tokens");
  const problem = response.ok ? null : await response.json().catch(() => null) as { error?: string } | null;
  return <>
    <SettingsPageHeader title="Agent access" description="Read-only, expiring tokens for explicitly selected projects in this organization." />
    {response.ok ? <AgentTokensClient data={await response.json() as AgentTokensData} /> : <div role="alert">
      {response.status === 401 ? <p>Sign in again to manage agent access.</p> :
        response.status === 403 ? <p>{problem?.error === "Owner or editor required"
          ? "Ask an organization owner or editor to manage agent access."
          : "You do not have permission to manage agent access for this project."}</p> :
        response.status === 404 ? <p>{problem?.error === "Agent access disabled" ? "Agent access is off. Ask your operator to enable MCP and PII scrubbing." : "This project is unavailable. Switch projects and try again."}</p> :
        <p>Could not load agent access. <Link className="underline" href="/dashboard/settings/agent-access">Try again</Link>.</p>}
    </div>}
  </>;
}
