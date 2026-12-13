"use client";

import { useFormSubmission } from "@/app/components/dashboard/settings/use-form-submission";
import { createBillingPortalAction } from "@/app/dashboard/actions";
import { FormFeedback, SettingsBtn } from "@/app/components/dashboard/settings/settings-ui";

export function BillingPortalButton({
  organizationId,
  label = "Manage billing",
  variant = "primary",
}: {
  organizationId: string;
  label?: string;
  variant?: "primary" | "outline";
}) {
  const { pending, feedback, submit } = useFormSubmission();

  return (
    <div>
    <SettingsBtn
      type="button"
      variant={variant}
      disabled={pending}
      onClick={() => {
        void submit(async () => {
          const r = await createBillingPortalAction(organizationId);
          if (!r.ok) return { kind: "error", message: r.error };
          window.location.href = r.url;
          return { kind: "success", message: "Opening billing portal." };
        });
      }}
    >
      {pending ? "Opening billing…" : label}
    </SettingsBtn>
    <FormFeedback feedback={feedback} />
    </div>
  );
}
