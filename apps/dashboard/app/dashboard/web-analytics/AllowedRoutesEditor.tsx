"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/app/components/ui/shadcn/button";
import { MAX_ROUTE_PASTE, previewRouteImport, type AllowedRoute, type RouteValidator } from "./route-import";

const PAGE_SIZE = 15;
const input = "w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const fields = [["id", "Route ID", 64], ["label", "Display label", 64], ["category", "Category", 32]] as const;
const empty = { id: "", label: "", category: "" };

function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    const trigger = document.activeElement;
    node?.showModal();
    node?.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
    return () => {
      node?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);
  return <dialog ref={dialog} aria-labelledby={id} onKeyDown={(event) => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault(); }}
    onCancel={(event) => { event.preventDefault(); close(); }}
    className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg overflow-auto rounded-xl border border-border bg-card p-5 text-foreground shadow-xl backdrop:bg-black/60">
    <h3 id={id} className="mb-4 text-base font-semibold">{title}</h3>
    {children}
  </dialog>;
}

export function AllowedRoutesEditor({ rows, onChange, limit, validate, title }: {
  rows: AllowedRoute[]; onChange: (rows: AllowedRoute[]) => void; limit: number; validate: RouteValidator; title: string;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(0);
  const [modal, setModal] = useState<"edit" | "bulk">();
  const [original, setOriginal] = useState<string>();
  const [draft, setDraft] = useState<AllowedRoute>(empty);
  const [issue, setIssue] = useState<string>();
  const [remove, setRemove] = useState(false);
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<ReturnType<typeof previewRouteImport>>();
  const [notice, setNotice] = useState("");
  const categories = [...new Set(rows.map((route) => route.category))].sort((a, b) => a.localeCompare(b));
  const liveCategory = categories.includes(category) ? category : "";
  const needle = query.trim().toLowerCase();
  const filtered = rows.filter((route) => (!liveCategory || route.category === liveCategory) &&
    (!needle || route.id.toLowerCase().includes(needle) || route.label.toLowerCase().includes(needle)));
  const last = Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1);
  const current = Math.min(page, last);
  const close = () => setModal(undefined);
  const openEdit = (route?: AllowedRoute) => {
    setOriginal(route?.id); setDraft(route ?? empty); setIssue(undefined); setRemove(false); setModal("edit");
  };
  const finishEdit = () => {
    const value = { id: draft.id.trim(), label: draft.label.trim(), category: draft.category.trim() };
    const error = validate(value);
    if (error) return setIssue(error);
    if (rows.some((route) => route.id === value.id && route.id !== original)) return setIssue("That route ID is already allowed.");
    if (!original && rows.length >= limit) return setIssue(`This allowlist is limited to ${limit} routes.`);
    onChange(original ? rows.map((route) => route.id === original ? value : route) : [...rows, value]);
    setNotice(original ? "Route edit staged. Save collection settings to apply it." : "Route added to the draft. Save collection settings to apply it.");
    close();
  };
  const acceptBulk = () => {
    const checked = previewRouteImport(text, rows, limit, validate);
    setPreview(checked);
    if (!checked.routes.length || checked.errors.length) return;
    onChange([...rows, ...checked.routes]);
    setNotice(`${checked.routes.length} routes added to the draft. Save collection settings to apply them.`);
    close();
  };
  return <section className="space-y-3" aria-labelledby={id}>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 id={id} className="text-sm font-semibold">{title} <span className="ml-1 font-normal text-muted-foreground">{rows.length} / {limit}</span></h3>
        <p className="mt-1 text-xs text-muted-foreground">Use the same fixed IDs in your instrumentation. Do not enter URLs or user data.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => openEdit()} disabled={rows.length >= limit}>Add route</Button>
        <Button type="button" variant="outline" size="sm" onClick={() => { setText(""); setPreview(undefined); setModal("bulk"); }} disabled={rows.length >= limit}>Bulk paste</Button>
      </div>
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="text-xs font-medium">Search route ID or label<input type="search" className={input + " mt-1"} value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} /></label>
      <label className="text-xs font-medium">Filter by category<select className={input + " mt-1"} value={liveCategory} onChange={(e) => { setCategory(e.target.value); setPage(0); }}>
        <option value="">All categories</option>{categories.map((name) => <option key={name}>{name}</option>)}
      </select></label>
    </div>
    <div className="overflow-hidden rounded-lg border border-border">
      <table aria-labelledby={id} className="w-full table-fixed text-left text-xs">
        <thead className="bg-background text-muted-foreground"><tr><th scope="col" className="px-2 py-2 sm:w-[34%]">Route ID</th><th scope="col" className="px-2 py-2">Label</th><th scope="col" className="px-2 py-2">Category</th><th scope="col" className="w-12 py-2"><span className="sr-only">Actions</span></th></tr></thead>
        <tbody className="divide-y divide-border">
          {filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map((route) => <tr key={route.id}>
            <th scope="row" className="break-all px-2 py-1 font-mono font-normal">{route.id}</th>
            <td className="break-words px-2 py-1">{route.label}</td><td className="break-words px-2 py-1">{route.category}</td>
            <td><Button type="button" variant="ghost" size="sm" className="h-8 px-1.5" aria-label={`Edit ${route.id}`} onClick={() => openEdit(route)}>Edit</Button></td>
          </tr>)}
          {!filtered.length && <tr><td colSpan={4} className="p-3 text-muted-foreground">{rows.length ? "No routes match these filters." : "No routes yet."}</td></tr>}
        </tbody>
      </table>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <span role="status">{filtered.length ? `${current * PAGE_SIZE + 1}–${Math.min(filtered.length, (current + 1) * PAGE_SIZE)} of ${filtered.length}` : "0 routes"}</span>
      {last > 0 && <div className="flex gap-2"><Button type="button" variant="outline" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</Button>
        <Button type="button" variant="outline" size="sm" disabled={current === last} onClick={() => setPage(current + 1)}>Next</Button></div>}
    </div>
    {notice && <p className="text-xs text-muted-foreground" role="status">{notice}</p>}
    {modal === "edit" && <Modal title={original ? "Edit route" : "Add route"} close={close}>
      <div className="space-y-3">
        {fields.map(([name, label, max]) => <label key={name} className="block text-xs font-medium">{label}<input
          data-initial-focus={name === (original ? "label" : "id") ? "" : undefined} value={draft[name]} readOnly={name === "id" && !!original}
          maxLength={max} autoCapitalize="none" className={input + " mt-1"} onChange={(e) => { setDraft({ ...draft, [name]: e.target.value }); setIssue(undefined); }} /></label>)}
        {original && <p className="text-xs text-muted-foreground">Route IDs stay fixed to preserve their history. To stop counting an ID, explicitly remove it.</p>}
        {issue && <p role="alert" className="text-sm text-destructive">{issue}</p>}
        {remove && <p role="alert" className="text-xs text-destructive">Removing this ID stops collection for it after saving. Historical counts are not deleted.</p>}
        <div className="flex flex-wrap gap-2">
          {remove ? <Button type="button" size="sm" variant="destructive" onClick={() => {
            onChange(rows.filter((item) => item.id !== original));
            setNotice("Route removal staged. Save collection settings to apply it.");
            close();
          }}>Confirm removal</Button> : <Button type="button" size="sm" onClick={finishEdit}>{original ? "Apply edit" : "Add to draft"}</Button>}
          {original && !remove && <Button type="button" size="sm" variant="ghost" onClick={() => setRemove(true)}>Remove route</Button>}
          <Button type="button" variant="outline" size="sm" onClick={close}>Cancel</Button>
        </div>
      </div>
    </Modal>}
    {modal === "bulk" && <Modal title="Bulk paste route IDs" close={close}>
      <div className="space-y-3">
        <label className="block text-xs font-medium">Route records<textarea data-initial-focus="" className={input + " mt-1 font-mono"} rows={5}
          maxLength={MAX_ROUTE_PASTE + 1} placeholder={"id,label,category\nhome,Homepage,Public pages"} value={text}
          onChange={(e) => { setText(e.target.value); setPreview(undefined); }} /></label>
        <p className="text-xs text-muted-foreground">Paste a JSON array with id, label and category, or CSV/TSV in that order. A header row is optional. Only curated public route IDs; nothing is fetched.</p>
        {preview?.errors.length ? <ul role="alert" className="max-h-32 space-y-1 overflow-auto break-words text-xs text-destructive">{preview.errors.map((error) => <li key={error}>{error}</li>)}</ul> : null}
        {preview?.routes.length ? <div className="space-y-2" aria-label="Import preview">
          <p role="status" className="text-sm">{preview.routes.length} new routes ready. Existing routes will be kept.</p>
          <ul className="max-h-44 space-y-1 overflow-auto break-words rounded border border-border p-2 text-xs">{preview.routes.map((route) =>
            <li key={route.id}><code>{route.id}</code> · {route.label} · {route.category}</li>)}</ul>
        </div> : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => setPreview(previewRouteImport(text, rows, limit, validate))}>Preview routes</Button>
          {preview?.routes.length ? <Button type="button" size="sm" onClick={acceptBulk}>Add {preview.routes.length} to draft</Button> : null}
          <Button type="button" size="sm" variant="ghost" onClick={close}>Cancel</Button>
        </div>
      </div>
    </Modal>}
  </section>;
}
