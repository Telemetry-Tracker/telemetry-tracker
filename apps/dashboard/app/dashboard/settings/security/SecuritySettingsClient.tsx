"use client";

import { useFormSubmission } from "@/app/components/dashboard/settings/use-form-submission";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  changePasswordAction,
  fetchAuthSessionsAction,
  revokeAuthSessionAction,
  revokeOtherAuthSessionsAction,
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
  SettingsBtn,
  SettingsInput,
  SettingsPill,
} from "@/app/components/dashboard/settings/settings-ui";
import { formatRelativeTime } from "@/lib/format-time";
import type { DashboardAuthSession } from "@/lib/security-settings";
import { formatSessionDevice } from "@/lib/session-display";

export function SecuritySettingsClient({
  initialSessions,
}: {
  initialSessions: DashboardAuthSession[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [sessions, setSessions] = useState(initialSessions);
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [currentPasswordError, setCurrentPasswordError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [newPasswordError, setNewPasswordError] = useState("");
  const passwordSubmission = useFormSubmission();
  const changingPassword = pending || passwordSubmission.pending;

  const otherSessions = useMemo(
    () => sessions.filter((session) => !session.current),
    [sessions]
  );

  function resetPasswordForm() {
    setCurrentPassword("");
    setCurrentPasswordError("");
    setNewPassword("");
    setConfirmPassword("");
    setPasswordError("");
    setNewPasswordError("");
    setShowPasswordForm(false);
  }

  async function refreshSessions() {
    const result = await fetchAuthSessionsAction();
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setSessions(result.sessions);
  }

  function changePassword() {
    if (newPassword.length < 8) {
      setNewPasswordError("Enter at least eight characters.");
      document.getElementById("new-password")?.focus();
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Enter the same new password again.");
      document.getElementById("confirm-new-password")?.focus();
      return;
    }
    void passwordSubmission.submit(async () => {
      const result = await changePasswordAction(currentPassword, newPassword);
      if (!result.ok) {
        if (result.field === "currentPassword") {
          setCurrentPasswordError(result.error);
          document.getElementById("current-password")?.focus();
        }
        return { kind: "error", message: result.error };
      }
      resetPasswordForm();
      await refreshSessions();
      router.refresh();
      return { kind: "success", message: "Password updated." };
    });
  }

  function revokeSession(sessionId: string) {
    startTransition(async () => {
      const result = await revokeAuthSessionAction(sessionId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setSessions((current) => current.filter((session) => session.id !== sessionId));
      toast.success("Session revoked");
      router.refresh();
    });
  }

  function revokeOtherSessions() {
    startTransition(async () => {
      const result = await revokeOtherAuthSessionsAction();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setSessions((current) => current.filter((session) => session.current));
      toast.success(
        result.revoked === 1
          ? "Revoked 1 other session"
          : `Revoked ${result.revoked} other sessions`
      );
      router.refresh();
    });
  }

  return (
    <>
      <SettingsPageHeader
        title="Security"
        description="Password, sessions, and account protection."
      />
      <SettingsPageBody>
        <Section title="Password">
          <FieldGroup>
            <Field
              label="Password"
              hint="Use a strong password you do not reuse on other sites."
            >
              {showPasswordForm ? (
                <div className="space-y-3">
                  <Field label="Current password" required error={currentPasswordError}>
                    <SettingsInput id="current-password" type="password" autoComplete="current-password" value={currentPassword}
                      onChange={(e) => { setCurrentPassword(e.target.value); setCurrentPasswordError(""); }} readOnly={changingPassword} />
                  </Field>
                  <Field label="New password" required hint="Use at least eight characters." error={newPasswordError}>
                    <SettingsInput id="new-password" type="password" autoComplete="new-password" value={newPassword}
                      onChange={(e) => { setNewPassword(e.target.value); setNewPasswordError(""); setPasswordError(""); }} disabled={changingPassword} />
                  </Field>
                  <Field label="Confirm new password" required error={passwordError}>
                    <SettingsInput id="confirm-new-password" type="password" autoComplete="new-password" value={confirmPassword}
                      onChange={(e) => { setConfirmPassword(e.target.value); setPasswordError(""); }} disabled={changingPassword} />
                  </Field>
                  {!changingPassword && (!currentPassword || !newPassword || !confirmPassword) &&
                    <p className="text-sm text-muted-foreground">Complete all three fields to update your password.</p>}
                  <div className="flex flex-wrap gap-2">
                    <SettingsBtn
                      variant="primary"
                      disabled={
                        changingPassword ||
                        !currentPassword ||
                        !newPassword ||
                        !confirmPassword
                      }
                      onClick={changePassword}
                    >
                      {changingPassword ? "Updating…" : "Update password"}
                    </SettingsBtn>
                    <SettingsBtn variant="ghost" disabled={changingPassword} onClick={resetPasswordForm}>
                      Cancel
                    </SettingsBtn>
                  </div>
                </div>
              ) : (
                <SettingsBtn variant="default" onClick={() => setShowPasswordForm(true)}>
                  Change password
                </SettingsBtn>
              )}
            </Field>
          </FieldGroup>
          <FormFeedback feedback={passwordSubmission.feedback} />
        </Section>

        <Section title="Two-factor authentication">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[13px]">Authenticator app</p>
              <p className="text-[12px] text-muted-foreground">
                Add a second factor for sign-in. Not available yet for self-hosted installs.
              </p>
            </div>
            <SettingsPill tone="muted">Coming soon</SettingsPill>
          </div>
        </Section>

        <Section
          title="Active sessions"
          description="Devices and browsers where you are signed in."
          footer={
            otherSessions.length > 0 ? (
              <SettingsBtn
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={revokeOtherSessions}
              >
                Revoke all other sessions
              </SettingsBtn>
            ) : undefined
          }
        >
          {sessions.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">No active sessions found.</p>
          ) : (
            <ul className="divide-y divide-border">
              {sessions.map((session) => {
                const device =
                  formatSessionDevice(session.deviceBrowser, session.deviceOs) ??
                  "Unknown device";
                const subtitle = session.current
                  ? "Current session"
                  : `Signed in ${formatRelativeTime(session.createdAt)}`;
                return (
                  <li key={session.id} className="flex items-center gap-3 py-3">
                    <div className="flex-1">
                      <div className="text-[13px]">{device}</div>
                      <div className="text-[11px] text-muted-foreground">{subtitle}</div>
                    </div>
                    {session.current ? (
                      <SettingsPill tone="success">This device</SettingsPill>
                    ) : (
                      <SettingsBtn
                        variant="ghost"
                        size="sm"
                        disabled={pending}
                        onClick={() => revokeSession(session.id)}
                      >
                        Revoke
                      </SettingsBtn>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        <Section title="Sign-in alerts">
          <FieldGroup>
            <Field
              label="New device sign-in"
              hint="Email alerts for new sign-ins are not available yet. Use active sessions below to review and revoke access."
            >
              <SettingsPill tone="muted">Not available yet</SettingsPill>
            </Field>
          </FieldGroup>
        </Section>
      </SettingsPageBody>
    </>
  );
}
