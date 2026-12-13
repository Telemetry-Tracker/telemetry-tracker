"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFormSubmission } from "@/app/components/dashboard/settings/use-form-submission";
import Link from "next/link";
import { resetPassword } from "@/app/auth/actions";
import {
  AuthSubmitButton,
  authInputCls,
} from "@/app/components/auth/AuthPageShell";
import { PasswordInput } from "@/app/components/ui/PasswordInput";

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [passwordError, setPasswordError] = useState("");
  const { pending, feedback, submit } = useFormSubmission();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    if (String(formData.get("password") ?? "").length < 8) {
      setPasswordError("Enter at least eight characters.");
      e.currentTarget.querySelector<HTMLInputElement>("#reset-password")?.focus();
      return;
    }
    formData.set("token", token);
    void submit(async () => {
      const result = await resetPassword(formData);
      if (!result.ok) return { kind: "error", message: result.error };
      router.push("/login");
      router.refresh();
      return { kind: "success", message: "Password updated." };
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <div>
        <label
          htmlFor="reset-password"
          className="mb-1.5 block text-xs uppercase tracking-[0.14em] text-muted-foreground"
        >
          New password (required)
        </label>
        <PasswordInput
          id="reset-password"
          name="password"
          autoComplete="new-password"
          required
          minLength={8}
          disabled={pending}
          onChange={() => setPasswordError("")}
          aria-invalid={Boolean(passwordError)}
          aria-describedby={passwordError ? "reset-password-hint reset-password-error" : "reset-password-hint"}
          className={authInputCls}
        />
        <p id="reset-password-hint" className="mt-1.5 text-xs text-muted-foreground">Use at least eight characters.</p>
        {passwordError && <p id="reset-password-error" className="mt-1.5 text-xs text-destructive">{passwordError}</p>}
      </div>

      {feedback?.kind === "error" ? (
        <p className="text-sm text-destructive" role="alert">
          {feedback.message}
        </p>
      ) : null}

      <AuthSubmitButton pending={pending}>
        {pending ? "Updating…" : "Update password"}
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
