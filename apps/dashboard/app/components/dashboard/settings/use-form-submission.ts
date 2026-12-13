"use client";

import { useRef, useState } from "react";

type Feedback = { kind: "error" | "success"; message: string };

export function useFormSubmission() {
  const active = useRef(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  async function submit(action: () => Promise<Feedback>) {
    if (active.current) return;
    active.current = true;
    setPending(true);
    setFeedback(null);
    try {
      setFeedback(await action());
    } catch {
      setFeedback({ kind: "error", message: "Could not complete the request. Try again." });
    } finally {
      active.current = false;
      setPending(false);
    }
  }

  return { pending, feedback, submit };
}
