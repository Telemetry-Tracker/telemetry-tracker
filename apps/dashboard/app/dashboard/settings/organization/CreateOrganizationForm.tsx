"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { createOrganizationAction } from "@/app/dashboard/actions";
import { useFormSubmission } from "@/app/components/dashboard/settings/use-form-submission";
import { Field, FormFeedback, SettingsBtn, SettingsInput } from "@/app/components/dashboard/settings/settings-ui";

export function CreateOrganizationForm({
  planIntent,
}: {
  planIntent?: "pro" | "business" | null;
}) {
  const router = useRouter();
  const { pending, feedback, submit } = useFormSubmission();
  const [nameError, setNameError] = useState("");

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const formData = new FormData(form);
    if (!String(formData.get("name") ?? "").trim()) {
      setNameError("Enter an organization name.");
      form.querySelector<HTMLInputElement>("#org-name")?.focus();
      return;
    }
    void submit(async () => {
      const result = await createOrganizationAction(formData);
      if (!result.ok) return { kind: "error", message: result.error };
      form.reset();
      if (planIntent) router.push(`/dashboard/settings/billing?plan=${planIntent}`);
      else router.refresh();
      return { kind: "success", message: "Organization created." };
    });
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-3">
      <Field label="Name" required hint="For example, Acme Inc." error={nameError}>
        <SettingsInput id="org-name" name="name" maxLength={120} placeholder="Acme Inc."
          autoComplete="organization" readOnly={pending} onChange={() => setNameError("")} />
      </Field>
      <FormFeedback feedback={feedback} />
      <SettingsBtn type="submit" variant="primary" disabled={pending}>
        {pending ? "Creating…" : "Create organization"}
      </SettingsBtn>
    </form>
  );
}
