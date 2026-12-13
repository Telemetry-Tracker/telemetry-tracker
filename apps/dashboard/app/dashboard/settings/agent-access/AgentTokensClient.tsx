"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Field, FormFeedback, Section, SettingsBtn, SettingsInput } from "@/app/components/dashboard/settings/settings-ui";
import { useFormSubmission } from "@/app/components/dashboard/settings/use-form-submission";
import { createAgentToken, revokeAgentToken } from "./actions";
export type AgentTokensData = {
  projects: { id: string; name: string }[]; defaultProjectId: string;
  tokens: { id: string; name: string; project_ids: string[]; expires_at: string; revoked_at: string | null; last_used_at: string | null; usage_count: number; last_tool: string | null }[];
};
export function AgentTokensClient({ data }: { data: AgentTokensData }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const submission = useFormSubmission();
  const [projectError, setProjectError] = useState("");
  const [secret, setSecret] = useState<string>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<string>();
  return <div className="space-y-6">
    <p className="text-sm text-muted-foreground">Data retrieved by your agent may be sent to the AI provider you choose. <Link href="/docs/mcp" className="underline">Setup and security guide</Link>.</p>
    {secret && <Section title="Copy your token now — shown once">
      <code className="block break-all rounded border border-border p-3">{secret}</code>
      <SettingsBtn type="button" onClick={async () => { try { await navigator.clipboard.writeText(secret); } catch { setError("Clipboard unavailable. Select and copy the token."); } }}>Copy</SettingsBtn>
      <SettingsBtn type="button" onClick={() => setSecret(undefined)}>Done</SettingsBtn>
    </Section>}
    {notice && <FormFeedback feedback={{ kind: "success", message: notice }} />}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <Section title="Create read token">
      <form className="flex max-w-lg flex-col gap-3" onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const values = new FormData(form);
        const projectIds = values.getAll("projects").map(String);
        if (!projectIds.length) {
          setProjectError("Select at least one project.");
          form.querySelector<HTMLInputElement>('[name="projects"]')?.focus();
          return;
        }
        setProjectError("");
        void submission.submit(async () => {
          const result = await createAgentToken({
            name: String(values.get("name") ?? ""), projectIds, expiryDays: Number(values.get("days")),
          });
          if (result.error) return { kind: "error", message: result.error };
          setSecret(result.token);
          form.reset();
          router.refresh();
          return { kind: "success", message: "Read token created. Copy it now." };
        });
      }}>
        <Field label="Name" required hint="For example, Triage agent.">
          <SettingsInput name="name" maxLength={120} readOnly={submission.pending} />
        </Field>
        <fieldset disabled={submission.pending} aria-describedby={projectError ? "agent-token-project-error" : undefined}>
          <legend>Select at least one project (required)</legend>
          {data.projects.map((p) => <label key={p.id} className="block"><input type="checkbox" name="projects" value={p.id} defaultChecked={p.id === data.defaultProjectId} onChange={() => setProjectError("")} /> {p.name}</label>)}
          {projectError && <p id="agent-token-project-error" className="text-sm text-destructive">{projectError}</p>}
        </fieldset>
        <Field label="Expires after days" required hint="Choose between 1 and 365 days.">
          <SettingsInput name="days" type="number" defaultValue={90} min={1} max={365} readOnly={submission.pending} />
        </Field>
        <SettingsBtn type="submit" disabled={pending || submission.pending}>{submission.pending ? "Creating…" : "Create token"}</SettingsBtn>
        <FormFeedback feedback={submission.feedback} />
      </form>
    </Section>
    <Section title="Read tokens">
      <ul className="space-y-4">{data.tokens.map((t) => <li key={t.id} className="rounded border border-border p-3 text-sm">
        <strong>{t.name}</strong><p>Projects: {t.project_ids.map((id) => data.projects.find((p) => p.id === id)?.name ?? "Unavailable project").join(", ")}</p>
        <p>Expires: {new Date(t.expires_at).toLocaleString()} · Last used: {t.last_used_at ? new Date(t.last_used_at).toLocaleString() : "Never"}</p>
        <p>Requests: {t.usage_count} · Last tool: {t.last_tool ?? "None"} · {t.revoked_at ? "Revoked" : new Date(t.expires_at) <= new Date() ? "Expired" : "Active"}</p>
        {!t.revoked_at && <SettingsBtn type="button" disabled={pending} onClick={() => {
          if (!window.confirm(`Revoke “${t.name}”? Agents using this token will lose access immediately.`)) return;
          startTransition(async () => {
            setNotice("");
            const result = await revokeAgentToken(t.id);
            setError(result.error);
            if (!result.error) {
              setNotice(`“${t.name}” was revoked.`);
              router.refresh();
            }
          });
        }}>Revoke</SettingsBtn>}
      </li>)}</ul>
    </Section>
  </div>;
}
