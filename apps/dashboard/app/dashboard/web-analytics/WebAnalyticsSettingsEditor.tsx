"use client";

import { Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/app/components/ui/shadcn/button";
import { saveWebAnalyticsSettings } from "./actions";
import type { WebAnalyticsSettings, WebAnalyticsSettingsInput } from "./model";
import { analyticsSettingsValidator, webAnalyticsLimits } from "./settings-validation";

const fieldClass = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const fields = [
  ["id", "Route ID", "tools_pdf", 64],
  ["label", "Display label", "PDF Tools", 64],
  ["category", "Category", "Tools", 32],
] as const;

export function WebAnalyticsSettingsEditor({ settings, projectId }: { settings: WebAnalyticsSettings; projectId: string }) {
  const sectionId = useId();
  const nextRow = useRef(settings.routes.length);
  const [enabled, setEnabled] = useState(settings.enabled);
  const [origins, setOrigins] = useState(settings.allowedOrigins.join("\n"));
  const [rows, setRows] = useState(settings.routes.map((route, key) => ({ ...route, key })));
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string }>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const input: WebAnalyticsSettingsInput = {
      enabled,
      allowedOrigins: origins.split(/\r?\n/).map((origin) => origin.trim()).filter(Boolean),
      routes: rows.map(({ id, label, category }) => ({ id, label: label.trim(), category: category.trim() })),
    };
    const validated = analyticsSettingsValidator.safeParse(input);
    if (!validated.success) {
      setFeedback({ ok: false, message: validated.error.issues[0]?.message ?? "Check the settings." });
      return;
    }
    setPending(true);
    setFeedback(undefined);
    try {
      const result = await saveWebAnalyticsSettings(projectId, validated.data);
      if (result.ok) {
        setEnabled(result.settings.enabled);
        setOrigins(result.settings.allowedOrigins.join("\n"));
        setRows(result.settings.routes.map((route) => ({ ...route, key: nextRow.current++ })));
        setFeedback({ ok: true, message: "Settings saved." });
      } else {
        setFeedback({ ok: false, message: result.message });
      }
    } catch {
      setFeedback({ ok: false, message: "Could not save settings. Your changes are still here." });
    } finally {
      setPending(false);
    }
  }

  return (
    <details className="rounded-xl border border-border bg-card" open={!settings.enabled || undefined}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 rounded-xl px-5 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck aria-hidden className="size-4 text-brand" /> Collection settings</span>
        <span className="text-xs text-muted-foreground">Owner controls · expand</span>
      </summary>
      <form className="space-y-5 border-t border-border p-5" onSubmit={submit} aria-labelledby={sectionId}>
        <h2 className="sr-only" id={sectionId}>Web Analytics collection settings</h2>
        <fieldset className="min-w-0 space-y-5" disabled={pending}>
          <div className="rounded-lg border border-border bg-background px-4 py-3">
            <label className="flex cursor-pointer items-start gap-3 text-sm font-medium">
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--brand)]" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
              <span>Enable collection for this project<span className="mt-1 block text-xs font-normal text-muted-foreground">Off by default. When off, new pageviews are no longer counted.</span></span>
            </label>
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-medium" htmlFor={sectionId + "-origins"}>Allowed website origins</label>
            <p className="text-xs text-muted-foreground" id={sectionId + "-origins-help"}>One exact HTTPS origin per line, without a trailing slash or path. Add both www and apex if you use both.</p>
            <textarea id={sectionId + "-origins"} aria-describedby={sectionId + "-origins-help"} className={fieldClass + " font-mono"} placeholder="https://example.com" rows={3} value={origins} onChange={(event) => setOrigins(event.target.value)} />
          </div>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-medium">Allowed route IDs</h3>
                <p className="mt-1 text-xs text-muted-foreground">Use the same fixed IDs in your instrumentation. Labels and categories appear only in the report.</p>
              </div>
              <Button type="button" variant="outline" size="sm" disabled={rows.length >= webAnalyticsLimits.routes}
                onClick={() => setRows([...rows, { key: nextRow.current++, id: "", label: "", category: "" }])}>
                <Plus aria-hidden /> Add route
              </Button>
            </div>
            {rows.map((row, index) => (
              <fieldset key={row.key} className="grid min-w-0 gap-2 rounded-lg border border-border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)_auto] sm:items-end">
                <legend className="sr-only">Route {index + 1}</legend>
                {fields.map(([name, label, placeholder, max]) => (
                  <label key={name} className="min-w-0 text-xs font-medium text-muted-foreground">
                    {label}<input className={fieldClass + " mt-1"} placeholder={placeholder} maxLength={max} autoCapitalize={name === "id" ? "none" : undefined} value={row[name]}
                      onChange={(event) => setRows((before) => before.map((item) => item.key === row.key ? { ...item, [name]: event.target.value } : item))} />
                  </label>
                ))}
                <Button aria-label={`Remove route ${index + 1}`} size="icon" variant="ghost" type="button"
                  onClick={() => setRows((before) => before.filter((item) => item.key !== row.key))}>
                  <Trash2 aria-hidden />
                </Button>
              </fieldset>
            ))}
          </div>
          <Button type="submit">{pending ? "Saving…" : "Save settings"}</Button>
        </fieldset>
        {feedback ? <p className={feedback.ok ? "text-sm text-success" : "text-sm text-destructive"} role={feedback.ok ? "status" : "alert"}>{feedback.message}</p> : null}
      </form>
    </details>
  );
}
