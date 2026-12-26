"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Field, FormFeedback, SettingsBtn, SettingsInput } from "@/app/components/dashboard/settings/settings-ui";
import { useFormSubmission } from "@/app/components/dashboard/settings/use-form-submission";
import { createProjectAction } from "@/app/dashboard/actions";

export function CreateProjectForm({ organizationId, onboarding }: { organizationId: string; onboarding: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [showSlug, setShowSlug] = useState(!onboarding);
  const [nameError, setNameError] = useState("");
  const [slugError, setSlugError] = useState("");
  const { pending, feedback, submit } = useFormSubmission();
  const explicitSlug = slug.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64) || "project";

  return (
    <form noValidate onSubmit={(event) => {
      event.preventDefault();
      const form = event.currentTarget;
      if (!name.trim()) {
        setNameError("Enter a project name.");
        form.querySelector<HTMLInputElement>('[name="name"]')?.focus();
        return;
      }
      const data = new FormData(form);
      void submit(async () => {
        const result = await createProjectAction(data);
        if (!result.ok) {
          if ("field" in result && result.field === "slug") {
            setShowSlug(true);
            setSlugError(result.error);
            requestAnimationFrame(() => form.querySelector<HTMLInputElement>('[name="slug"]')?.focus());
          }
          return { kind: "error", message: result.error };
        }
        setName("");
        setSlug("");
        if (result.next) router.push(result.next);
        else router.refresh();
        return { kind: "success", message: "Project created." };
      });
    }}>
      <input type="hidden" name="organizationId" value={organizationId} />
      {onboarding ? <input type="hidden" name="onboarding" value="1" /> : null}
      <Field label="Project name" required hint="For example, Mobile app." error={nameError}>
        <SettingsInput name="name" value={name} maxLength={120} readOnly={pending}
          onChange={(event) => { setName(event.target.value); setNameError(""); }} />
      </Field>
      {!showSlug ? (
        <button type="button" className="my-2 block text-sm text-muted-foreground underline" onClick={() => setShowSlug(true)}>Advanced: customize project slug</button>
      ) : <Field label="Slug" optional hint={slug.trim() ? `Will be saved as ${explicitSlug}.` : "Leave blank to generate a slug from the name, for example mobile-app."} error={slugError}>
        <SettingsInput name="slug" value={slug} maxLength={120} autoComplete="off" readOnly={pending}
          onChange={(event) => { setSlug(event.target.value); setSlugError(""); }} />
      </Field>}
      <SettingsBtn type="submit" variant="primary" disabled={pending}>
        {pending ? "Creating project…" : "Create project"}
      </SettingsBtn>
      <FormFeedback feedback={feedback} />
    </form>
  );
}
