"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { enrollAffiliate } from "@/app/affiliates/actions";
import { affiliateReferralUrl, affiliateTermsPath } from "@/lib/affiliate-program";

export function AffiliateEnrollment({
  termsVersion,
  affiliate,
}: {
  termsVersion: string;
  affiliate: { code: string; state: string } | null;
}) {
  const [accepted, setAccepted] = useState(false);
  const [newCode, setNewCode] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const code = affiliate?.code ?? newCode;

  if (affiliate && affiliate.state !== "active") {
    return <p>Your affiliate link is disabled. <Link href="/contact" className="underline">Contact support</Link> for help.</p>;
  }
  if (code) {
    return (
      <div role="status" className="space-y-2">
        <p className="font-medium">Your affiliate link</p>
        <input aria-label="Your affiliate link" readOnly value={affiliateReferralUrl(code)}
          onFocus={(event) => event.currentTarget.select()}
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" />
      </div>
    );
  }
  return (
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      if (!accepted) return;
      setError(undefined);
      startTransition(async () => {
        try {
          const result = await enrollAffiliate({ accepted, termsVersion });
          if (result.ok) setNewCode(result.code);
          else setError(result.error);
        } catch {
          setError("Could not submit. Reload the page and review the current terms before trying again.");
        }
      });
    }}>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" required checked={accepted} disabled={pending}
          onChange={(event) => setAccepted(event.target.checked)} className="mt-1 accent-brand" />
        <span>
          I have read and accept the{" "}
          <Link href={affiliateTermsPath(termsVersion)} target="_blank" rel="noopener noreferrer" className="underline">
            Affiliate Program Terms (version {termsVersion})
          </Link>.
        </span>
      </label>
      <button type="submit" disabled={!accepted || pending}
        className="rounded-full bg-primary px-5 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
        {pending ? "Creating your link…" : "Get my affiliate link"}
      </button>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </form>
  );
}
