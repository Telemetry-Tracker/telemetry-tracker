"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { renameOrganizationAction } from "@/app/dashboard/actions";
import {
  Field,
  FormFeedback,
  Section,
  SettingsBtn,
  SettingsInput,
} from "@/app/components/dashboard/settings/settings-ui";
import { useFormSubmission } from "@/app/components/dashboard/settings/use-form-submission";

export function OrganizationRenameSection({
  organizationId,
  organizationName,
  canRename,
}: {
  organizationId: string;
  organizationName: string;
  canRename: boolean;
}) {
  const router = useRouter();
  const { pending, feedback, submit } = useFormSubmission();
  const [invalid, setInvalid] = useState(false);
  const [name, setName] = useState(organizationName);

  useEffect(() => {
    setName(organizationName);
  }, [organizationId, organizationName]);

  function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setInvalid(true);
      event.currentTarget.querySelector("input")?.focus();
      return;
    }
    void submit(async () => {
      if (trimmed === organizationName) return { kind: "success", message: "No changes to save." };
      const result = await renameOrganizationAction(organizationId, trimmed);
      if (!result.ok) return { kind: "error", message: result.error };
      router.refresh();
      return { kind: "success", message: "Workspace renamed." };
    });
  }

  return (
    <div id="rename-workspace" className="scroll-mt-24">
      <Section
        title="Workspace name"
        description={
          canRename
            ? "This name appears in the organization switcher and invites."
            : "Only organization owners can rename the workspace."
        }
        className="max-w-lg"
      >
        {canRename ? (
          <form className="flex flex-col gap-3" noValidate onSubmit={onSave}>
            <Field label="Name" required hint="For example, Acme Inc." error={invalid ? "Enter a workspace name." : undefined}>
              <SettingsInput id="workspace-name" name="name" maxLength={120} value={name}
                onChange={(event) => { setName(event.target.value); setInvalid(false); }}
                autoComplete="organization" readOnly={pending} />
            </Field>
            <FormFeedback feedback={feedback} />
            <SettingsBtn
              type="submit"
              variant="primary"
              disabled={pending}
            >
              {pending ? "Saving…" : "Save workspace name"}
            </SettingsBtn>
          </form>
        ) : (
          <p className="m-0 text-sm font-medium text-foreground">{organizationName}</p>
        )}
      </Section>
    </div>
  );
}
