"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import { useFormSubmission } from "@/app/components/dashboard/settings/use-form-submission";
import Link from "next/link";
import { requestPasswordReset } from "@/app/auth/actions";
import {
  AuthField,
  AuthSubmitButton,
} from "@/app/components/auth/AuthPageShell";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const { pending, feedback, submit } = useFormSubmission();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setEmailError("Enter a valid email address, for example you@company.com.");
      e.currentTarget.querySelector<HTMLInputElement>("#forgot-email")?.focus();
      return;
    }
    const formData = new FormData();
    formData.set("email", email.trim());
    void submit(async () => {
      const result = await requestPasswordReset(formData);
      return result.ok ? { kind: "success", message: result.message } : { kind: "error", message: result.error };
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <AuthField
        id="forgot-email"
        label="Email"
        type="email"
        autoComplete="email"
        value={email}
        onChange={(value) => { setEmail(value); setEmailError(""); }}
        error={emailError}
        hint="Use the email address you signed up with."
        placeholder="you@company.com"
      />

      {feedback?.kind === "error" ? (
        <p className="text-sm text-destructive" role="alert">
          {feedback.message}
        </p>
      ) : null}
      {feedback?.kind === "success" ? (
        <p className="text-sm text-muted-foreground" role="status">
          {feedback.message}
        </p>
      ) : null}
      <AuthSubmitButton pending={pending}>
        {pending ? "Sending…" : "Send reset link"}
      </AuthSubmitButton>

      <p className="text-center text-sm text-muted-foreground">
        <Link
          href="/login"
          className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
        >
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
