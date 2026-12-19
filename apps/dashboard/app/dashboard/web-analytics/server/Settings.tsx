"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/app/components/ui/shadcn/button";
import { saveServerCountSettings, updateServerCountCredential } from "./actions";
import { MAX_SERVER_ROUTES, type ServerCountSettings } from "./model";

const fieldClass = "mt-1 w-full min-w-0 rounded-md border border-input bg-background px-2 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const fields = [["id", "Route ID", "home", 64], ["label", "Display label", "Homepage", 64], ["category", "Category", "Public pages", 32]] as const;

export function ServerCountSettingsEditor({ settings, projectId }: { settings: ServerCountSettings; projectId: string }) {
  const sectionId = useId();
  const nextRow = useRef(settings.routes.length);
  const inFlight = useRef(false);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const credentialViewEpoch = useRef(0);
  const [enabled, setEnabled] = useState(settings.enabled);
  const [rows, setRows] = useState(settings.routes.map((route, key) => ({ ...route, key })));
  const [configured, setConfigured] = useState(settings.tokenConfigured);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string }>();
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState<"rotate" | "revoke">();
  const [oneTimeToken, setOneTimeToken] = useState<string>();

  function start() {
    if (inFlight.current) return false;
    inFlight.current = true;
    setPending(true);
    setFeedback(undefined);
    return true;
  }
  function finish() { inFlight.current = false; setPending(false); }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!start()) return;
    try {
      const result = await saveServerCountSettings(projectId, {
        enabled,
        routes: rows.map(({ id, label, category }) => ({ id: id.trim(), label: label.trim(), category: category.trim() })),
      });
      if (result.ok) {
        setEnabled(result.settings.enabled);
        setConfigured(result.settings.tokenConfigured);
        setRows(result.settings.routes.map((route) => ({ ...route, key: nextRow.current++ })));
        setFeedback({ ok: true, message: "Server collection settings saved." });
      } else setFeedback(result);
    } catch { setFeedback({ ok: false, message: "Settings could not be saved." }); }
    finally { finish(); }
  }

  async function changeCredential(operation: "rotate" | "revoke") {
    if (!start()) return;
    setConfirm(undefined);
    setOneTimeToken(undefined);
    const viewEpoch = credentialViewEpoch.current;
    try {
      const result = await updateServerCountCredential(projectId, operation);
      if (result.ok) {
        setConfigured(operation === "rotate");
        if (detailsRef.current?.open && credentialViewEpoch.current === viewEpoch) setOneTimeToken(result.token); // Never show a late credential after closing settings.
        setFeedback({ ok: true, message: operation === "rotate" ? "Credential generated." : "Credential revoked." });
      } else setFeedback(result);
    } catch { setFeedback({ ok: false, message: "The credential could not be changed." }); }
    finally { finish(); }
  }

  return (
    <details ref={detailsRef} className="rounded-xl border border-border bg-card"
      onToggle={(event) => { if (!event.currentTarget.open) { credentialViewEpoch.current++; setOneTimeToken(undefined); setConfirm(undefined); } }}>
      <summary className="cursor-pointer rounded-xl px-5 py-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Server collection settings</summary>
      <section className="space-y-5 border-t border-border p-5" aria-labelledby={sectionId}>
        <h2 id={sectionId} className="sr-only">Server document request collection settings</h2>
        <form className="space-y-3" onSubmit={save}>
          <fieldset disabled={pending} className="space-y-4">
            <label className="flex items-start gap-2 text-sm font-medium">
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--brand)]" checked={enabled} disabled={!settings.available && !enabled} onChange={(event) => setEnabled(event.target.checked)} />
              <span>Enable server document collection<span className="block text-xs font-normal text-muted-foreground">Off by default. Configure and review your server counting setup before turning this on.</span></span>
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h3 className="text-sm font-medium">Allowed server route IDs</h3><p className="mt-1 text-xs text-muted-foreground">Use the same fixed IDs in your server allowlist (up to {MAX_SERVER_ROUTES}). Do not enter URLs or user data.</p></div>
              <Button type="button" variant="outline" size="sm" disabled={rows.length >= MAX_SERVER_ROUTES}
                onClick={() => setRows((before) => [...before, { key: nextRow.current++, id: "", label: "", category: "" }])}>Add route</Button>
            </div>
            {rows.map((row, i) => <fieldset key={row.key} className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)_auto] sm:items-end">
              <legend className="sr-only">Server route {i + 1}</legend>
              {fields.map(([name, label, placeholder, max]) => <label key={name} className="text-xs font-medium text-muted-foreground">
                {label}<input required className={fieldClass} placeholder={placeholder} maxLength={max} autoCapitalize={name === "id" ? "none" : undefined} value={row[name]}
                  onChange={(event) => setRows((before) => before.map((item) => item.key === row.key ? { ...item, [name]: event.target.value } : item))} />
              </label>)}
              <Button aria-label={`Remove server route ${i + 1}`} size="sm" variant="ghost" type="button" onClick={() => setRows((before) => before.filter((item) => item.key !== row.key))}>Remove</Button>
            </fieldset>)}
            <Button type="submit" size="sm">Save server settings</Button>
          </fieldset>
        </form>
        <div className="space-y-3 border-t border-border pt-4">
          <h3 className="text-sm font-semibold">Server credential</h3>
          {!settings.available && <p className="text-xs text-muted-foreground">This installation is not accepting new server credentials.</p>}
          <p className="text-xs text-muted-foreground">Send this credential only from your server. It is separate from project and SDK keys and must never be embedded in client code. {configured ? "A server credential is configured." : "No server credential is configured."}</p>
          {!confirm && !oneTimeToken && <div className="flex flex-wrap gap-2">
            {configured ? <>
              <Button type="button" size="sm" variant="outline" disabled={pending || !settings.available} onClick={() => setConfirm("rotate")}>Rotate credential</Button>
              <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setConfirm("revoke")}>Revoke credential</Button>
            </> : <Button type="button" size="sm" variant="outline" disabled={pending || !settings.available} onClick={() => void changeCredential("rotate")}>Generate credential</Button>}
          </div>}
          {confirm && <div className="rounded-lg border border-border p-3" aria-label="Confirm server credential change">
            <p className="text-sm">{confirm === "rotate" ? "Rotating immediately invalidates the previous credential. Update your server to resume ingestion." : "Revoking immediately stops ingestion using the current credential. It does not delete historical counts."}</p>
            <div className="mt-2 flex gap-2">
              <Button type="button" size="sm" onClick={() => void changeCredential(confirm)}>{confirm === "rotate" ? "Confirm rotation" : "Confirm revocation"}</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setConfirm(undefined)}>Cancel</Button>
            </div>
          </div>}
          {oneTimeToken && <div className="space-y-2 rounded-lg border border-border bg-background p-3" aria-label="One-time server credential">
            <p className="text-sm">Copy this value into your server’s secret store now. It cannot be shown again.</p>
            <label className="block text-xs font-medium">New server credential
              <input className={fieldClass + " font-mono"} value={oneTimeToken} readOnly autoComplete="off" spellCheck={false} onFocus={(event) => event.currentTarget.select()} />
            </label>
            <Button type="button" size="sm" variant="outline" onClick={() => setOneTimeToken(undefined)}>Hide credential</Button>
          </div>}
        </div>
        {feedback && <p role={feedback.ok ? "status" : "alert"} className="text-sm">{feedback.message}</p>}
      </section>
    </details>
  );
}
