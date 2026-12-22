"use client";

import { useState } from "react";
import { setDashboardProjectIdForWorkspace } from "@/app/dashboard/actions";

export function WorkspaceProjectLinks({ organizationId, projects, individualHref }: {
  organizationId: string; projects: { id: string; name: string }[]; individualHref: string;
}) {
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState<string>();
  async function select(id: string) {
    setPending(id); setError(undefined);
    try {
      const result = await setDashboardProjectIdForWorkspace(id, organizationId);
      if (result.ok) { window.location.assign(individualHref); return; }
      setError(result.error);
    } catch { setError("Could not switch projects. Try again."); }
    setPending(undefined);
  }
  return <>
    {error && <p role="alert" className="mb-2 text-sm text-muted-foreground">{error}</p>}
    <ul className="divide-y divide-border">
      {projects.map(({ id, name }) => <li key={id} className="flex items-center justify-between gap-3 py-2">
        <span className="min-w-0 break-words text-sm">{name}</span>
        <button type="button" disabled={!!pending} aria-label={`Open Overview for ${name}`}
          onClick={() => void select(id)} className="shrink-0 rounded px-2.5 py-1.5 text-sm text-brand hover:bg-accent disabled:opacity-50">
          {pending === id ? "Opening…" : "Open Overview"}
        </button>
      </li>)}
    </ul>
  </>;
}
