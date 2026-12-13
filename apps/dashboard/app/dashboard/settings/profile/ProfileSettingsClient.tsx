"use client";

import { useFormSubmission } from "@/app/components/dashboard/settings/use-form-submission";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import {
  removeAvatarAction,
  updateProfileAction,
  uploadAvatarAction,
} from "@/app/dashboard/actions";
import {
  SettingsPageBody,
  SettingsPageHeader,
} from "@/app/components/dashboard/settings/SettingsPageHeader";
import {
  Field,
  FieldGroup,
  FormFeedback,
  Section,
  SettingsAvatar,
  SettingsBtn,
  SettingsInput,
  SettingsPill,
} from "@/app/components/dashboard/settings/settings-ui";
import type { DashboardUser } from "@/lib/dashboard-user";

export function ProfileSettingsClient({ user }: { user: DashboardUser }) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { pending, feedback, submit } = useFormSubmission();
  const avatar = useFormSubmission();
  const [savedDisplayName, setSavedDisplayName] = useState(user.displayName ?? "");
  const [displayName, setDisplayName] = useState(savedDisplayName);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl);
  const dirty = useMemo(
    () => displayName.trim() !== savedDisplayName.trim(),
    [displayName, savedDisplayName]
  );

  function discard() {
    setDisplayName(savedDisplayName);
  }

  function save() {
    void submit(async () => {
      const result = await updateProfileAction(displayName);
      if (!result.ok) return { kind: "error", message: result.error };
      const next = result.displayName ?? "";
      setSavedDisplayName(next);
      setDisplayName(next);
      router.refresh();
      return { kind: "success", message: "Profile updated." };
    });
  }

  const avatarName = displayName.trim() || user.email;
  const avatarBusy = pending || avatar.pending;

  function onAvatarSelected(file: File | undefined) {
    if (!file) return;
    void avatar.submit(async () => {
      const formData = new FormData();
      formData.set("avatar", file);
      const result = await uploadAvatarAction(formData);
      if (!result.ok) return { kind: "error", message: result.error };
      setAvatarUrl(result.avatarUrl);
      router.refresh();
      return { kind: "success", message: "Avatar updated." };
    });
  }

  function removeAvatar() {
    void avatar.submit(async () => {
      const result = await removeAvatarAction();
      if (!result.ok) return { kind: "error", message: result.error };
      setAvatarUrl(null);
      router.refresh();
      return { kind: "success", message: "Avatar removed." };
    });
  }

  return (
    <>
      <SettingsPageHeader
        title="Profile"
        description="How you appear across Telemetry Tracker. Your display name is visible to other members of your organization."
        actions={
          <>
            <SettingsBtn variant="ghost" disabled={!dirty || pending} onClick={discard}>
              Discard
            </SettingsBtn>
            <SettingsBtn variant="primary" disabled={!dirty || pending} onClick={save} aria-describedby={!dirty ? "no-settings-changes" : undefined}>
              {pending ? "Saving…" : "Save changes"}
            </SettingsBtn>
          </>
        }
      />
      <SettingsPageBody>
        {!dirty && !pending && <p id="no-settings-changes" className="text-sm text-muted-foreground">No unsaved changes.</p>}
        <FormFeedback feedback={feedback} />
        <Section
          title="Avatar"
          description="Upload a profile photo. JPEG, PNG, or WebP up to 512 KB and 1024×1024 px. Initials are shown when no image is set."
        >
          <FormFeedback feedback={avatar.feedback} />
          <div className="flex flex-wrap items-center gap-5">
            <SettingsAvatar name={avatarName} src={avatarUrl} size={72} />
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                disabled={avatarBusy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  onAvatarSelected(file);
                }}
              />
              <SettingsBtn
                variant="default"
                disabled={avatarBusy}
                onClick={() => fileInputRef.current?.click()}
              >
                {avatar.pending ? "Uploading…" : avatarUrl ? "Replace photo" : "Upload photo"}
              </SettingsBtn>
              {avatarUrl ? (
                <SettingsBtn variant="ghost" disabled={avatarBusy} onClick={removeAvatar}>
                  Remove
                </SettingsBtn>
              ) : null}
            </div>
          </div>
        </Section>
        <Section title="Profile information">
          <FieldGroup>
            <Field label="Display name" optional hint="Leave blank to display your email instead.">
              <SettingsInput
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={120}
                disabled={pending}
              />
            </Field>
            <Field label="Email" htmlFor="profile-email">
              <div className="flex items-center gap-2">
                <SettingsInput id="profile-email" value={user.email} readOnly className="flex-1" />
                <SettingsPill tone="success">Verified</SettingsPill>
              </div>
            </Field>
          </FieldGroup>
        </Section>
      </SettingsPageBody>
    </>
  );
}
