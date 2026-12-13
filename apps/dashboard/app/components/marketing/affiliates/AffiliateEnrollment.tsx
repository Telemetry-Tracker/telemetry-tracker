"use client";

import Link from "next/link";
import { useState } from "react";
import { useFormSubmission } from "@/app/components/dashboard/settings/use-form-submission";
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
  const { pending, feedback, submit } = useFormSubmission();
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
      void submit(async () => {
        const result = await enrollAffiliate({ accepted, termsVersion });
        if (!result.ok) return { kind: "error", message: result.error };
        setNewCode(result.code);
        return { kind: "success", message: "Affiliate link created." };
      });
    }}>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" required aria-describedby={accepted ? undefined : "affiliate-terms-help"} checked={accepted} disabled={pending}
          onChange={(event) => setAccepted(event.target.checked)} className="mt-1 accent-brand" />
        <span>
          Required. I have read and accept the{" "}
          <Link href={affiliateTermsPath(termsVersion)} target="_blank" rel="noopener noreferrer" className="underline">
            Affiliate Program Terms (version {termsVersion})
          </Link>.
        </span>
      </label>
      {!accepted && <p id="affiliate-terms-help" className="text-sm text-muted-foreground">Accept the affiliate terms to create your link.</p>}
      <button type="submit" aria-describedby={accepted ? undefined : "affiliate-terms-help"} disabled={!accepted || pending}
        className="rounded-full bg-primary px-5 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
        {pending ? "Creating your link…" : "Get my affiliate link"}
      </button>
      {feedback?.kind === "error" ? <p role="alert" className="text-sm text-destructive">{feedback.message}</p> : null}
    </form>
  );
}
