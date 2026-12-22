"use client";

import { ShieldCheck } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { AllowedRoutesEditor } from "./AllowedRoutesEditor";
import { Button } from "@/app/components/ui/shadcn/button";
import { saveWebAnalyticsSettings } from "./actions";
import type { WebAnalyticsSettings, WebAnalyticsSettingsInput } from "./model";
import { analyticsSettingsValidator, browserAnalyticsRouteValidator, webAnalyticsLimits } from "./settings-validation";

const fieldClass = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
function validateRoute(value: unknown) {
  const validated = browserAnalyticsRouteValidator.safeParse(value);
  return validated.success ? undefined : validated.error.issues[0]?.message ?? "Invalid route record.";
}

export function WebAnalyticsSettingsEditor({ settings, projectId }: { settings: WebAnalyticsSettings; projectId: string }) {
  const sectionId = useId();
  const inFlight = useRef(false);
  const snapshot = useRef<WebAnalyticsSettingsInput>({ enabled: settings.enabled, allowedOrigins: settings.allowedOrigins, routes: settings.routes });
  const [enabled, setEnabled] = useState(settings.enabled);
  const [origins, setOrigins] = useState(settings.allowedOrigins.join("\n"));
  const [rows, setRows] = useState(settings.routes);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string }>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const input: WebAnalyticsSettingsInput = {
      enabled,
      allowedOrigins: origins.split(/\r?\n/).map((origin) => origin.trim()).filter(Boolean),
      routes: rows,
    };
    const validated = analyticsSettingsValidator.safeParse(input);
    if (!validated.success) {
      setFeedback({ ok: false, message: validated.error.issues[0]?.message ?? "Check the settings." });
      return;
    }
    inFlight.current = true;
    setPending(true);
    setFeedback(undefined);
    try {
      const result = await saveWebAnalyticsSettings(projectId, validated.data, snapshot.current);
      if (result.ok) {
        snapshot.current = { enabled: result.settings.enabled, allowedOrigins: result.settings.allowedOrigins, routes: result.settings.routes };
        setEnabled(result.settings.enabled);
        setOrigins(result.settings.allowedOrigins.join("\n"));
        setRows(result.settings.routes);
        setFeedback({ ok: true, message: "Settings saved." });
      } else {
        setFeedback({ ok: false, message: result.message });
      }
    } catch {
      setFeedback({ ok: false, message: "Could not save settings. Your changes are still here." });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <details open id="browser-collection" className="scroll-mt-24 rounded-xl border border-border bg-card">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 rounded-xl px-5 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck aria-hidden className="size-4 text-brand" /> Browser collection settings</span>
        <span className="text-xs text-muted-foreground">Owner controls</span>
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
          <AllowedRoutesEditor rows={rows} onChange={setRows} limit={webAnalyticsLimits.routes} validate={validateRoute} title="Allowed browser route IDs" />
          <Button type="submit">{pending ? "Saving…" : "Save settings"}</Button>
        </fieldset>
        {feedback ? <p className={feedback.ok ? "text-sm text-success" : "text-sm text-destructive"} role={feedback.ok ? "status" : "alert"}>{feedback.message}</p> : null}
      </form>
    </details>
  );
}
