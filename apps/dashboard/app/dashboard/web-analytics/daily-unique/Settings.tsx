"use client";

import { useId, useRef, useState } from "react";
import { Button } from "@/app/components/ui/shadcn/button";
import { saveDailyUniqueSettings } from "./actions";
import { DAILY_UNIQUE_THRESHOLD_EXPLANATION, DAILY_UNIQUE_TITLE, type DailyUniqueSettings } from "./model";

export function DailyUniqueSettingsEditor({ projectId, settings }: { projectId: string; settings: DailyUniqueSettings }) {
  const title = useId();
  const help = useId();
  const [current, setCurrent] = useState(settings);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string }>();
  const inFlight = useRef(false);

  async function change() {
    if (inFlight.current || !current.canManageSettings || (!current.available && !current.enabled)) return;
    inFlight.current = true;
    setPending(true);
    setFeedback(undefined);
    try {
      const result = await saveDailyUniqueSettings(projectId, { enabled: !current.enabled });
      if (result.ok) {
        setCurrent(result.settings);
        setFeedback({ ok: true, message: result.settings.enabled ? "Daily visitor estimation is on." : "Daily visitor estimation is off." });
      } else setFeedback(result);
    } catch { setFeedback({ ok: false, message: "Could not save this setting. Reload to check its current state." }); }
    finally { inFlight.current = false; setPending(false); }
  }

  return <section id="daily-unique-collection" aria-labelledby={title} className="scroll-mt-24 space-y-3 rounded-xl border border-border bg-card p-5">
    <div><h2 id={title} className="text-sm font-semibold">{DAILY_UNIQUE_TITLE}</h2>
      <p className="mt-1 text-sm text-muted-foreground" id={help}>Off by default. This is separate from browser pageviews and server document requests. Only complete UTC days are reported. {DAILY_UNIQUE_THRESHOLD_EXPLANATION} Turning this on is not visitor consent. Your website must obtain consent before collecting this measurement.</p></div>
    <p className="text-sm"><span className="font-medium">Collection: {current.enabled && current.available ? "on" : "off"}</span>
      {!current.available && <span className="ml-1 text-muted-foreground">· Not approved for this project on this installation.</span>}</p>
    {!current.canManageSettings ? <p className="text-xs text-muted-foreground">Only a project owner can change this setting.</p>
      : <Button type="button" variant="outline" size="sm" aria-describedby={help} disabled={pending || (!current.available && !current.enabled)} onClick={() => void change()}>
        {pending ? "Saving…" : current.enabled ? "Turn off daily visitor estimation" : "Enable daily visitor estimation"}
      </Button>}
    {!current.enabled && <p className="text-xs text-muted-foreground">Turning off collection does not erase previously finalized estimates.</p>}
    {feedback && <p role={feedback.ok ? "status" : "alert"} className={feedback.ok ? "text-sm" : "text-sm text-destructive"}>{feedback.message}</p>}
  </section>;
}
