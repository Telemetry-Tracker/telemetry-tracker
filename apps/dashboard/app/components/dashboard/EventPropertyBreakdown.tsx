"use client";
import { useState, type FormEvent } from "react";
import { eventPropertyBreakdownHref } from "@/lib/events-export-url";

type Breakdown = {
  total: number;
  buckets: { kind: "value" | "missing" | "too_long"; value: unknown; count: number }[];
  otherCount: number;
};

export function EventPropertyBreakdown({ filters }: { filters: Record<string, string> }) {
  const [property, setProperty] = useState("");
  const href = eventPropertyBreakdownHref(filters, property);
  const [response, setResponse] = useState<{ href: string; data?: Breakdown; error?: string }>();
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setResponse(undefined);
    try {
      const result = await fetch(href, { cache: "no-store" });
      if (!result.ok) {
        setResponse({ href, error: result.status === 413
          ? "Too many matching events. Narrow the date range or filters."
          : "Could not load a breakdown. Check the property key and try again." });
        return;
      }
      setResponse({ href, data: await result.json() });
    } catch {
      setResponse({ href, error: "Could not load a breakdown. Check your connection." });
    } finally {
      setPending(false);
    }
  }
  const current = response?.href === href ? response : undefined;
  return (
    <details className="space-y-3 rounded-md border p-3">
      <summary className="cursor-pointer font-medium">Break down by event property</summary>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => void submit(event)}>
        <label className="grid gap-1 text-sm">
          JSON property key
          <input className="rounded border bg-background px-2 py-1" value={property}
            maxLength={256} placeholder="e.g. scenario" onChange={(event) => setProperty(event.target.value)} />
        </label>
        <button type="submit" className="rounded border px-3 py-1 text-sm disabled:opacity-50"
          disabled={pending || !property.trim()}>{pending ? "Loading…" : "Show breakdown"}</button>
      </form>
      <p className="text-sm text-muted-foreground">Uses the current filters. Enter an exact top-level key. Shows the 25 most frequent buckets.</p>
      {current?.error && <p role="alert" className="text-sm">{current.error}</p>}
      {current?.data && (
        <div className="space-y-1 text-sm" aria-live="polite">
          <p>Matching occurrences: {current.data.total.toLocaleString()}</p>
          <dl>
            {current.data.buckets.map(({ kind, value, count }, index) => (
              <div className="flex flex-wrap justify-between gap-2" key={index}>
                <dt className="break-all font-mono">{kind === "missing" ? "Property missing" :
                  kind === "too_long" ? "Value too large to display" : JSON.stringify(value)}</dt>
                <dd>{count.toLocaleString()}</dd>
              </div>
            ))}
            {current.data.otherCount > 0 && <div className="flex justify-between gap-2">
              <dt>Other values</dt><dd>{current.data.otherCount.toLocaleString()}</dd>
            </div>}
          </dl>
        </div>
      )}
    </details>
  );
}
