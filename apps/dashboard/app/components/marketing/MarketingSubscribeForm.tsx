"use client";

import { useId, useState, type FormEvent } from "react";
import { useFormSubmission } from "@/app/components/dashboard/settings/use-form-submission";
import { subscribeToProductUpdates } from "@/app/marketing/actions";
import { authInputClassName } from "@/lib/input-classes";

type MarketingSubscribeFormProps = {
  compact?: boolean;
  idPrefix?: string;
};

export function MarketingSubscribeForm({
  compact = false,
  idPrefix = "marketing",
}: MarketingSubscribeFormProps) {
  const fieldId = `${idPrefix}-subscribe-${useId()}`;
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const { pending, feedback, submit } = useFormSubmission();

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const input = e.currentTarget.querySelector<HTMLInputElement>('input[type="email"]');
    const trimmed = email.trim();
    if (!input?.validity.valid) {
      setEmailError("Enter a valid email address, for example you@company.com.");
      input?.focus();
      return;
    }
    void submit(async () => {
      const result = await subscribeToProductUpdates(trimmed);
      if (!result.ok) return { kind: "error", message: result.error };
      setEmail("");
      return { kind: "success", message: result.message };
    });
  }

  return (
    <div className={compact ? "" : "rounded-2xl border border-border bg-surface/40 p-5"}>
      {!compact ? (
        <p className="text-sm font-medium text-foreground">Product updates</p>
      ) : null}
      <p className={`text-sm text-muted-foreground ${compact ? "mt-0" : "mt-1"}`}>
        Release notes and feature announcements. Unsubscribe anytime.
      </p>
      <p className="mt-2 text-xs text-muted-foreground" id={`${fieldId}-hint`}>Email required. For example, you@company.com.</p>
      <form onSubmit={onSubmit} className={`flex ${compact ? "mt-3 flex-col gap-2 sm:flex-row" : "mt-4 flex-col gap-2 sm:flex-row"}`} noValidate>
        <label htmlFor={`${fieldId}-email`} className="sr-only">
          Email for product updates
        </label>
        <input
          id={`${fieldId}-email`}
          type="email"
          required
          aria-invalid={Boolean(emailError)}
          aria-describedby={`${fieldId}-hint${emailError ? ` ${fieldId}-error` : ""}`}
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setEmailError("");
          }}
          placeholder="you@company.com"
          disabled={pending}
          className={`min-w-0 flex-1 ${authInputClassName}`}
        />
        <button
          type="submit"
          disabled={pending}
          className="shrink-0 rounded-lg bg-brand px-4 py-2.5 text-sm font-medium text-brand-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {pending ? "Subscribing…" : "Subscribe"}
        </button>
      </form>
      {emailError || feedback?.kind === "error" ? (
        <p id={`${fieldId}-error`} className="mt-2 text-xs text-destructive" role="alert">
          {emailError || feedback?.message}
        </p>
      ) : null}
      {feedback?.kind === "success" ? (
        <p className="mt-2 text-xs text-success" role="status">
          {feedback.message}
        </p>
      ) : null}
    </div>
  );
}
