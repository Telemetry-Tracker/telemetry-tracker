"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { login } from "@/app/auth/actions";
import {
  AuthField,
  AuthPageShell,
  AuthSubmitButton,
  authInputCls,
} from "@/app/components/auth/AuthPageShell";
import { PasswordInput } from "@/app/components/ui/PasswordInput";
import { crossAuthHref, resolvePostLoginPath } from "@/lib/auth-href";
import { appendCookieConsentToFormData } from "@/lib/cookie-consent-client";
import {
  fieldErrorsFromZod,
  loginSchema,
  type LoginFormValues,
} from "@/lib/auth-schemas";
import type { CookieConsentChoice } from "@/lib/cookie-consent";

type LoginPageFormProps = {
  serverChoice: CookieConsentChoice | null;
};

export function LoginPageForm({ serverChoice }: LoginPageFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = resolvePostLoginPath(searchParams.get("next"));

  const [values, setValues] = useState<LoginFormValues>({ email: "", password: "" });
  const [errors, setErrors] = useState<Partial<Record<keyof LoginFormValues, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function update<K extends keyof LoginFormValues>(key: K, val: LoginFormValues[K]) {
    setValues((v) => ({ ...v, [key]: val }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
    if (formError) setFormError(null);
  }

  const submitting = useRef(false);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current) return;
    const parsed = loginSchema.safeParse(values);
    if (!parsed.success) {
      const nextErrors = fieldErrorsFromZod(parsed.error.issues) as typeof errors;
      setErrors(nextErrors);
      const firstInvalid = (["email", "password"] as const).find((field) => nextErrors[field]);
      if (firstInvalid) e.currentTarget.querySelector<HTMLElement>(`#login-${firstInvalid}`)?.focus();
      return;
    }

    setErrors({});
    setFormError(null);
    const formData = new FormData();
    formData.set("email", parsed.data.email);
    formData.set("password", parsed.data.password);
    appendCookieConsentToFormData(formData, serverChoice);

    submitting.current = true;
    startTransition(async () => {
      try {
        const result = await login(formData);
        if (!result.ok) {
          setFormError(result.error);
          return;
        }
        router.push(next);
        router.refresh();
      } catch {
        setFormError("Could not complete the request. Try again.");
      } finally {
        submitting.current = false;
      }
    });
  }

  return (
    <AuthPageShell mode="login">
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        <AuthField
          id="login-email"
          label="Email"
          type="email"
          autoComplete="email"
          value={values.email}
          onChange={(v) => update("email", v)}
          error={errors.email}
          placeholder="you@company.com"
        />
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="login-password"
              className="text-xs uppercase tracking-[0.14em] text-muted-foreground"
            >
              Password (required)
            </label>
            <Link
              href="/forgot-password"
              className="text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              Forgot?
            </Link>
          </div>
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            value={values.password}
            onChange={(e) => update("password", e.target.value)}
            placeholder="••••••••"
            disabled={pending}
            className={authInputCls}
            required
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? "login-password-error" : undefined}
          />
          {errors.password ? (
            <p id="login-password-error" className="mt-1.5 text-xs text-destructive">{errors.password}</p>
          ) : null}
        </div>

        {formError ? (
          <p className="text-sm text-destructive" role="alert">
            {formError}
          </p>
        ) : null}

        <AuthSubmitButton pending={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </AuthSubmitButton>

        <p className="text-center text-sm text-muted-foreground">
          New here?{" "}
          <Link
            href={crossAuthHref("/register", searchParams)}
            className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
          >
            Create an account
          </Link>
        </p>
      </form>
    </AuthPageShell>
  );
}
