"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/app/components/ui/shadcn/button";
import { saveScopeMappings } from "./actions";
import {
  approvedSource, replaceScopeRows, scopeLabels, scopeMappingsMatch, scopeRows,
  type ScopeChoices, type ScopeMappings, type ScopeRow, type ScopeSource,
} from "./model";

const PAGE_SIZE = 10;
const input = "mt-1 w-full min-w-0 rounded-md border border-input bg-background px-2 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const title = "App and Environment mappings";
const sourceNames: Record<ScopeSource, string> = { browser: "Browser origins", server: "Server route IDs" };
const empty = { key: "", app: "", environment: "" };

export function ScopeMappingsEditor({ projectId, mappings, choices, suggestions }: {
  projectId: string; mappings: ScopeMappings; choices: ScopeChoices; suggestions: { apps: string[]; environments: string[] };
}) {
  const id = useId();
  const [original, setOriginal] = useState(mappings);
  const [draft, setDraft] = useState(mappings);
  const [source, setSource] = useState<ScopeSource>("browser");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<{ row: ScopeRow; mode: "add" | "edit" | "bulk" }>();
  const [issue, setIssue] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; message: string }>();
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const editForm = useRef<HTMLFormElement>(null);
  const scopePicker = useRef<HTMLSelectElement>(null);
  const bulkButton = useRef<HTMLButtonElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<"bulk" | "save" | null>(null);
  const formOpen = editing !== undefined;
  useEffect(() => {
    if (formOpen) {
      editForm.current?.querySelector<HTMLElement>("select, input:not([readonly])")?.focus();
      return;
    }
    const target = returnFocus.current === "bulk" ? bulkButton.current : returnFocus.current === "save" ? saveButton.current : null;
    if (target) (target.disabled ? scopePicker.current : target)?.focus();
    returnFocus.current = null;
  }, [formOpen]);
  const rows = scopeRows(draft, source);
  const remaining = Object.entries(choices[source]).filter(([key]) => !rows.some((row) => row.key === key));
  // Do not undo an intentional, staged removal when applying a bulk mapping.
  const originalKeys = new Set(scopeRows(original, source).map((row) => row.key));
  const bulkTargets = remaining.filter(([key]) => !originalKeys.has(key));
  const search = query.trim().toLowerCase();
  const filtered = rows.filter(({ key, app, environment }) => !search ||
    [key, approvedSource(choices, source, key) ? choices[source][key] : undefined, app, environment].some((value) => value?.toLowerCase().includes(search)));
  const last = Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1);
  const current = Math.min(page, last);
  const invalidSources = (["browser", "server"] as const).flatMap((kind) =>
    scopeRows(draft, kind).filter((row) => !approvedSource(choices, kind, row.key)));
  const changed = !scopeMappingsMatch(original, draft);

  function stage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const { row, mode } = editing;
    const checked = scopeLabels.safeParse({ app: row.app.trim(), environment: row.environment.trim() });
    if (!checked.success) return setIssue(checked.error.issues[0]?.message ?? "Choose valid labels.");
    if (mode === "bulk") {
      if (!bulkTargets.length) return setIssue("No approved unmapped sources remain in this tab.");
      const additions = bulkTargets.map(([key]) => ({ key, ...checked.data }));
      setDraft(replaceScopeRows(draft, source, [...rows, ...additions]));
      returnFocus.current = "save";
      setMessage({ ok: true, message: `${additions.length} ${additions.length === 1 ? "mapping" : "mappings"} staged. Save mappings to apply them.` });
    } else {
      if (!approvedSource(choices, source, row.key)) return setIssue("Choose a currently approved source.");
      if (mode === "add" && rows.some((item) => item.key === row.key)) return setIssue("This source already has a mapping.");
      const mapping = { key: row.key, ...checked.data };
      setDraft(replaceScopeRows(draft, source, mode === "edit" ? rows.map((item) => item.key === row.key ? mapping : item) : [...rows, mapping]));
      setMessage({ ok: true, message: "Mapping staged. Save mappings to apply it." });
    }
    setEditing(undefined);
    setIssue("");
  }

  async function save() {
    if (inFlight.current || !changed || invalidSources.length || editing) return;
    inFlight.current = true;
    setPending(true);
    setMessage(undefined);
    try {
      const result = await saveScopeMappings(projectId, draft, original);
      if (result.ok) {
        setOriginal(result.mappings);
        setDraft(result.mappings);
        setMessage({ ok: true, message: "App and Environment mappings saved." });
      } else setMessage(result);
    } catch { setMessage({ ok: false, message: "Could not confirm these mappings. Your draft is still here." }); }
    finally { inFlight.current = false; setPending(false); }
  }

  return <section id="scope-mappings" aria-labelledby={id} className="scroll-mt-24 space-y-3 rounded-xl border border-border bg-card p-4 sm:p-5">
    <div><h2 id={id} className="text-sm font-semibold">{title}</h2>
      <p className="mt-1 text-xs text-muted-foreground">Give an approved website origin or server route one App and Environment. Labels apply only to eligible new counts after saving. Earlier measurements, collection permissions, and subscriptions do not change.</p></div>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="text-xs font-medium">Mapping source<select ref={scopePicker} className={input} value={source} disabled={pending || !!editing} onChange={(event) => {
        setSource(event.target.value === "server" ? "server" : "browser"); setPage(0); setQuery("");
      }}>{Object.entries(sourceNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
      <label className="text-xs font-medium">Search mappings<input className={input} type="search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} /></label>
    </div>
    <div className="overflow-hidden rounded-lg border border-border">
      <table className="w-full table-fixed text-left text-xs" aria-label={`${sourceNames[source]} mappings`}>
        <thead className="bg-background text-muted-foreground"><tr><th scope="col" className="w-[36%] px-2 py-2">Approved source</th><th scope="col" className="px-2 py-2">App</th><th scope="col" className="px-2 py-2">Environment</th><th scope="col" className="w-[4.25rem]"><span className="sr-only">Actions</span></th></tr></thead>
        <tbody className="divide-y divide-border">
          {filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map((row) => {
            const approved = approvedSource(choices, source, row.key);
            return <tr key={row.key}>
              <th scope="row" className="break-all px-2 py-2 font-normal">{row.key}
                {!approved && <span className="block text-xs text-destructive">No longer approved</span>}</th>
              <td className="break-words px-2 py-2">{row.app}</td><td className="break-words px-2 py-2">{row.environment}</td>
              <td><div className="flex flex-col items-start">
                {approved && <Button type="button" size="sm" variant="ghost" className="px-1.5" aria-label={`Edit mapping for ${row.key}`} disabled={pending || !!editing} onClick={() => {
                  setIssue(""); setEditing({ row, mode: "edit" });
                }}>Edit</Button>}
                <Button type="button" size="sm" variant="ghost" className="px-1.5" aria-label={`Remove mapping for ${row.key}`} disabled={pending || !!editing} onClick={() => {
                  setDraft(replaceScopeRows(draft, source, rows.filter((item) => item.key !== row.key)));
                  setMessage({ ok: true, message: "Removal staged. Historical counts are unchanged." });
                }}>Remove</Button>
              </div></td>
            </tr>;
          })}
          {!filtered.length && <tr><td className="p-3 text-muted-foreground" colSpan={4}>{rows.length ? "No mappings match this search." : "No mappings yet."}</td></tr>}
        </tbody>
      </table>
    </div>
    {last > 0 && <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <span role="status">{current * PAGE_SIZE + 1}–{Math.min(filtered.length, (current + 1) * PAGE_SIZE)} of {filtered.length} mappings</span>
      <div className="flex gap-2"><Button type="button" variant="outline" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</Button>
        <Button type="button" variant="outline" size="sm" disabled={current === last} onClick={() => setPage(current + 1)}>Next</Button></div>
    </div>}
    {!Object.keys(choices[source]).length && <p className="text-xs text-muted-foreground">Add an approved source in the {source === "browser" ? "browser origins" : "server routes"} settings below, then reload this page.</p>}
    {invalidSources.length > 0 && <p role="alert" className="text-xs text-destructive">Remove every mapping marked no longer approved before saving. Nothing is removed automatically.</p>}
    {editing ? <form ref={editForm} onSubmit={stage} className="space-y-3 rounded-lg border border-border p-3" aria-label={editing.mode === "bulk" ? "Map all approved unmapped sources" : editing.mode === "edit" ? "Edit source mapping" : "Add source mapping"}>
      {editing.mode === "bulk" && <p className="text-xs text-muted-foreground"><strong>{bulkTargets.length}</strong> approved unmapped {bulkTargets.length === 1 ? "source" : "sources"} in {sourceNames[source]}. This ignores the search filter and leaves all existing mappings and the other source tab unchanged.</p>}
      <div className={`grid gap-2 ${editing.mode === "bulk" ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
        {editing.mode !== "bulk" && <label className="text-xs font-medium">Approved source
          {editing.mode === "edit" ? <input className={input} readOnly value={editing.row.key} />
            : <select className={input} value={editing.row.key} onChange={(event) => setEditing({ ...editing, row: { ...editing.row, key: event.target.value } })}>
              <option value="">Choose a source</option>{remaining.map(([key, label]) => <option key={key} value={key}>{label === key ? key : `${label} (${key})`}</option>)}
            </select>}</label>}
        <label className="text-xs font-medium">App<input className={input} list={id + "-apps"} maxLength={64} value={editing.row.app} onChange={(event) => setEditing({ ...editing, row: { ...editing.row, app: event.target.value } })} /></label>
        <label className="text-xs font-medium">Environment<input className={input} list={id + "-environments"} maxLength={32} value={editing.row.environment} onChange={(event) => setEditing({ ...editing, row: { ...editing.row, environment: event.target.value } })} /></label>
        <datalist id={id + "-apps"}>{suggestions.apps.map((label) => <option key={label} value={label} />)}</datalist>
        <datalist id={id + "-environments"}>{suggestions.environments.map((label) => <option key={label} value={label} />)}</datalist>
      </div>
      <p className="text-xs text-muted-foreground">Use the same spelling and case for matching filters. Enter only non-personal App and Environment labels.</p>
      {issue && <p role="alert" className="text-xs text-destructive">{issue}</p>}
      <div className="flex flex-wrap gap-2"><Button type="submit" size="sm">{editing.mode === "bulk" ? `Stage ${bulkTargets.length} ${bulkTargets.length === 1 ? "mapping" : "mappings"}` : "Stage mapping"}</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => { if (editing.mode === "bulk") returnFocus.current = "bulk"; setEditing(undefined); setIssue(""); }}>Cancel</Button></div>
    </form> : <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" disabled={pending || !remaining.length} onClick={() => {
        setIssue(""); setEditing({ row: empty, mode: "add" });
      }}>Add mapping</Button>
      <Button type="button" variant="outline" size="sm" ref={bulkButton} disabled={pending || !bulkTargets.length} onClick={() => {
        setIssue(""); setEditing({ row: empty, mode: "bulk" });
      }}>Map all approved unmapped sources</Button>
      <Button type="button" size="sm" ref={saveButton} disabled={pending || !changed || invalidSources.length > 0} onClick={() => void save()}>{pending ? "Saving…" : "Save mappings"}</Button>
      {changed && <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => { setDraft(original); setMessage(undefined); }}>Discard draft</Button>}
    </div>}
    {message && <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-xs text-muted-foreground" : "text-sm text-destructive"}>{message.message}</p>}
  </section>;
}
