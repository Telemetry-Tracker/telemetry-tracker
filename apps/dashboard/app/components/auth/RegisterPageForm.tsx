"use client";

import { trackSignup } from "@/lib/signup-analytics";
import { readSignupAttribution } from "@/lib/signup-attribution";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import * as React from "react";
import { register } from "@/app/auth/actions";
import { LegalExternalLink } from "@/app/components/legal/LegalPageShell";
import {
  AuthField,
  AuthPageShell,
  AuthSubmitButton,
  authInputCls,
} from "@/app/components/auth/AuthPageShell";
import { PasswordInput } from "@/app/components/ui/PasswordInput";
import { crossAuthHref } from "@/lib/auth-href";
import { appendCookieConsentToFormData } from "@/lib/cookie-consent-client";
import {
  fieldErrorsFromZod,
  registerPageSchema,
  type RegisterPageValues,
} from "@/lib/auth-schemas";
import type { CookieConsentChoice } from "@/lib/cookie-consent";
import {
  readRememberedAffiliateReferral,
  rememberAffiliateReferral,
  resolveReferralFromParams,
} from "@/lib/affiliate-referral";
import { parsePaidPlanQueryParam } from "@/lib/plan-pricing";

type RegisterPageFormProps = {
  serverChoice: CookieConsentChoice | null;
};

export function RegisterPageForm({ serverChoice }: RegisterPageFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const inviteToken = searchParams.get("invite")?.trim() ?? "";

  const [values, setValues] = useState<RegisterPageValues>({
    name: "",
    email: "",
    password: "",
    confirm: "",
    termsAccepted: false,
    marketingOptIn: false,
  });
  const [errors, setErrors] = useState<Partial<Record<keyof RegisterPageValues, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function update<K extends keyof RegisterPageValues>(key: K, val: RegisterPageValues[K]) {
    setValues((v) => ({ ...v, [key]: val }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
    if (formError) setFormError(null);
  }

  const submitting = useRef(false);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current) return;
    const parsed = registerPageSchema.safeParse(values);
    if (!parsed.success) {
      const nextErrors = fieldErrorsFromZod(parsed.error.issues) as typeof errors;
      setErrors(nextErrors);
      const firstInvalid = (["name", "email", "password", "confirm", "termsAccepted"] as const).find((field) => nextErrors[field]);
      if (firstInvalid) e.currentTarget.querySelector<HTMLElement>(`#register-${firstInvalid}`)?.focus();
      return;
    }

    setErrors({});
    setFormError(null);

    const urlCode = resolveReferralFromParams(searchParams);
    const urlReferral = urlCode ? rememberAffiliateReferral(urlCode) : null;
    const stored = readRememberedAffiliateReferral();
    const referral = urlReferral ?? stored;

    const formData = new FormData();
    const attribution = readSignupAttribution();
    if (attribution) formData.set("signupAttribution", JSON.stringify(attribution));
    formData.set("email", parsed.data.email);
    formData.set("password", parsed.data.password);
    formData.set("displayName", parsed.data.name);
    formData.set("termsAccepted", "yes");
    if (parsed.data.marketingOptIn) formData.set("marketingOptIn", "yes");
    if (inviteToken) formData.set("inviteToken", inviteToken);
    if (referral) {
      formData.set("referralCode", referral.code);
      formData.set("referralCapturedAt", referral.capturedAt);
    }
    appendCookieConsentToFormData(formData, serverChoice);

    submitting.current = true;
    startTransition(async () => {
      try {
        const result = await register(formData);
        if (!result.ok) {
          setFormError(result.error);
          return;
        }
        trackSignup();
      
        // Preserve paid plan intent: redirect to org settings with plan (new users have no org yet)
        const paidPlan = parsePaidPlanQueryParam(searchParams.get("plan"));
        if (inviteToken) {
          router.push("/dashboard/overview");
        } else if (paidPlan) {
          router.push(`/dashboard/settings/organization?plan=${paidPlan}`);
        } else if (searchParams.get("next") === "/affiliates") {
          router.push("/affiliates");
        } else {
          router.push("/dashboard/settings/organization");
        }
        router.refresh();
      } catch {
        setFormError("Could not complete the request. Try again.");
      } finally {
        submitting.current = false;
      }
    });
  }

  return (
    <AuthPageShell mode="register">
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        <AuthField
          id="register-name"
          label="Full name"
          autoComplete="name"
          value={values.name}
          onChange={(v) => update("name", v)}
          error={errors.name}
          placeholder="Ada Lovelace"
        />
        <AuthField
          id="register-email"
          label="Work email"
          type="email"
          autoComplete="email"
          value={values.email}
          onChange={(v) => update("email", v)}
          error={errors.email}
          placeholder="you@company.com"
        />
        <div>
          <label
            htmlFor="register-password"
            className="mb-1.5 block text-xs uppercase tracking-[0.14em] text-muted-foreground"
          >
            Password (required)
          </label>
          <PasswordInput
            id="register-password"
            autoComplete="new-password"
            value={values.password}
            onChange={(e) => update("password", e.target.value)}
            placeholder="At least 8 characters"
            disabled={pending}
            className={authInputCls}
            required
            aria-invalid={!!errors.password}
            aria-describedby={"register-password-hint" + (errors.password ? " register-password-error" : "")}
          />
          <p id="register-password-hint" className="mt-1.5 text-xs text-muted-foreground">Use at least eight characters.</p>
          {errors.password ? (
            <p id="register-password-error" className="mt-1.5 text-xs text-destructive">{errors.password}</p>
          ) : null}
        </div>
        <div>
          <label
            htmlFor="register-confirm"
            className="mb-1.5 block text-xs uppercase tracking-[0.14em] text-muted-foreground"
          >
            Confirm password (required)
          </label>
          <PasswordInput
            id="register-confirm"
            autoComplete="new-password"
            value={values.confirm}
            onChange={(e) => update("confirm", e.target.value)}
            placeholder="Repeat password"
            disabled={pending}
            className={authInputCls}
            required
            aria-invalid={!!errors.confirm}
            aria-describedby={errors.confirm ? "register-confirm-error" : undefined}
          />
          {errors.confirm ? (
            <p id="register-confirm-error" className="mt-1.5 text-xs text-destructive">{errors.confirm}</p>
          ) : null}
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-background/50 px-3 py-3 text-sm leading-relaxed text-muted-foreground">
          <input
            type="checkbox"
            id="register-termsAccepted"
            required
            aria-invalid={Boolean(errors.termsAccepted)}
            aria-describedby={errors.termsAccepted ? "register-terms-error" : undefined}
            checked={values.termsAccepted}
            onChange={(e) => update("termsAccepted", e.target.checked)}
            disabled={pending}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-border accent-brand"
          />
          <span>
            Required. I agree to the{" "}
            <LegalExternalLink href="/terms">Terms of Service</LegalExternalLink> and{" "}
            <LegalExternalLink href="/privacy">Privacy Policy</LegalExternalLink>.
          </span>
        </label>
        {errors.termsAccepted ? (
          <p id="register-terms-error" className="-mt-2 text-xs text-destructive">{errors.termsAccepted}</p>
        ) : null}

        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-background/50 px-3 py-3 text-sm leading-relaxed text-muted-foreground">
          <input
            type="checkbox"
            checked={values.marketingOptIn}
            onChange={(e) => update("marketingOptIn", e.target.checked)}
            disabled={pending}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-border accent-brand"
          />
          <span>
            Optional. Send me product updates and release notes about Telemetry Tracker. You can unsubscribe
            anytime.
          </span>
        </label>

        {formError ? (
          <p className="text-sm text-destructive" role="alert">
            {formError}
          </p>
        ) : null}

        <AuthSubmitButton pending={pending}>
          {pending ? "Creating account…" : "Create account"}
        </AuthSubmitButton>

        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link
            href={crossAuthHref("/login", searchParams)}
            className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
          >
            Sign in
          </Link>
        </p>
      </form>
    </AuthPageShell>
  );
}
