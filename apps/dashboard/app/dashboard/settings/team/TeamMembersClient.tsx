"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type FormEvent } from "react";
import {
  inviteOrganizationMemberAction,
  removeOrganizationMemberAction,
  revokeOrganizationInviteAction,
  updateOrganizationMemberRoleAction,
  type PendingInviteRow,
} from "@/app/dashboard/actions";
import { Field, FormFeedback, Section, SettingsAvatar, SettingsBtn, SettingsInput } from "@/app/components/dashboard/settings/settings-ui";
import { useFormSubmission } from "@/app/components/dashboard/settings/use-form-submission";
import { toDashboardAvatarUrl } from "@/lib/avatar-url";
import { Table, TableWrap, tableDateColumnClass } from "@/app/components/ui/Table";
import { TimeAgo } from "@/app/components/TimeAgo";
import { toast } from "sonner";

export type TeamMemberRow = {
  userId: string;
  email: string;
  displayName: string | null;
  avatarUrl?: string | null;
  role: string;
  joinedAt: string;
};

const ROLES = ["VIEWER", "EDITOR", "OWNER"] as const;

export function TeamMembersClient({
  organizationId,
  members,
  currentUserId,
  canManageMembers,
  ownerCount,
  invites = [],
}: {
  organizationId: string;
  members: TeamMemberRow[];
  currentUserId: string;
  canManageMembers: boolean;
  ownerCount: number;
  invites?: PendingInviteRow[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const invitation = useFormSubmission();
  const [emailError, setEmailError] = useState("");
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [optimisticRoleByUser, setOptimisticRoleByUser] = useState<Record<string, string>>({});
  const [roleChangePendingFor, setRoleChangePendingFor] = useState<string | null>(null);

  useEffect(() => {
    setOptimisticRoleByUser((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const uid of Object.keys(prev)) {
        const row = members.find((m) => m.userId === uid);
        if (row && row.role === prev[uid]) {
          delete next[uid];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [members]);

  function onInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = form.querySelector<HTMLInputElement>("#invite-email");
    if (email && !email.validity.valid) {
      setEmailError("Enter a valid email address, for example colleague@company.com.");
      email.focus();
      return;
    }
    const formData = new FormData(form);
    formData.set("organizationId", organizationId);
    void invitation.submit(async () => {
      const result = await inviteOrganizationMemberAction(null, formData);
      if (!result.ok) return { kind: "error", message: result.error };
      setInviteUrl(result.inviteUrl ?? null);
      form.reset();
      router.refresh();
      return { kind: "success", message: result.inviteUrl ? "Invitation created. Copy the link to share it." : "Member added." };
    });
  }

  function onRoleChange(userId: string, role: string) {
    setRoleError(null);
    setOptimisticRoleByUser((prev) => ({ ...prev, [userId]: role }));
    startTransition(async () => {
      setRoleChangePendingFor(userId);
      try {
        const r = await updateOrganizationMemberRoleAction(organizationId, userId, role);
        if (!r.ok) {
          setOptimisticRoleByUser((prev) => {
            const n = { ...prev };
            delete n[userId];
            return n;
          });
          setRoleError(r.error);
          return;
        }
        router.refresh();
      } finally {
        setRoleChangePendingFor(null);
      }
    });
  }

  function onRemoveMember(m: TeamMemberRow) {
    if (!window.confirm(`Remove ${m.email} from this organization? They lose access to all its projects.`)) return;
    setRoleError(null);
    startTransition(async () => {
      const r = await removeOrganizationMemberAction(organizationId, m.userId);
      if (!r.ok) {
        setRoleError(r.error);
        return;
      }
      toast.success(`Removed ${m.email}`);
      router.refresh();
    });
  }

  function onRevokeInvite(inv: PendingInviteRow) {
    if (!window.confirm(`Revoke the invite for ${inv.email}? The invite link stops working.`)) return;
    setRoleError(null);
    startTransition(async () => {
      const r = await revokeOrganizationInviteAction(organizationId, inv.id);
      if (!r.ok) {
        setRoleError(r.error);
        return;
      }
      toast.success(`Invite for ${inv.email} revoked`);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {canManageMembers ? (
        <Section title="Invite member">
          <form noValidate onSubmit={onInvite} className="flex max-w-md flex-col gap-3">
            <Field label="Email" required hint="For example, colleague@company.com." error={emailError}>
              <SettingsInput id="invite-email" name="email" type="email" autoComplete="email" disabled={invitation.pending}
                onChange={() => setEmailError("")} />
            </Field>
            <Field label="Role" required hint="Viewer can view telemetry. Editor can also change project settings. Owner can manage membership and billing.">
              <select id="invite-role" name="role" className="w-full rounded-md border border-border bg-surface/60 px-3 py-1.5 text-[13px] outline-none focus:border-border-strong"
                disabled={invitation.pending} defaultValue="VIEWER">
                {ROLES.map((role) => <option key={role} value={role}>{role}</option>)}
              </select>
            </Field>
            <FormFeedback feedback={invitation.feedback} />
            {inviteUrl ? (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <p className="text-sm text-muted-foreground">
                  Share this link to register:{" "}
                  <code className="break-all text-xs text-foreground">{inviteUrl}</code>
                </p>
                <SettingsBtn
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(inviteUrl);
                      toast.success("Invite link copied to clipboard");
                    } catch {
                      toast.error("Could not copy invite link.");
                    }
                  }}
                  aria-label="Copy invite link"
                >
                  Copy link
                </SettingsBtn>
              </div>
            ) : null}
            <SettingsBtn type="submit" variant="primary" disabled={invitation.pending}>
              {invitation.pending ? "Sending…" : "Add or invite"}
            </SettingsBtn>
          </form>
        </Section>
      ) : null}

      {roleError ? (
        <p className="text-sm text-destructive" role="alert">
          {roleError}
        </p>
      ) : null}

      <Section title="Members">
        {members.length === 0 ? (
          <p className="text-sm text-muted-foreground">No members yet.</p>
        ) : (
          <TableWrap className="border-0 bg-transparent">
            <Table>
              <thead>
                <tr>
                  <th className="w-10" aria-label="Avatar" />
                  <th>Email</th>
                  <th className="hidden sm:table-cell">Name</th>
                  <th>Role</th>
                  <th className={tableDateColumnClass}>Joined</th>
                  {canManageMembers ? <th className="w-24">Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {members.map((m) => {
                  const isSelf = m.userId === currentUserId;
                  const isOnlyOwner = m.role === "OWNER" && ownerCount <= 1;
                  const canEditRole = canManageMembers && !(isSelf && isOnlyOwner);
                  return (
                    <tr key={m.userId}>
                      <td>
                        <SettingsAvatar
                          name={m.displayName?.trim() || m.email}
                          src={toDashboardAvatarUrl(m.avatarUrl ?? null)}
                          size={28}
                        />
                      </td>
                      <td>{m.email}</td>
                      <td className="hidden sm:table-cell">{m.displayName ?? "—"}</td>
                      <td>
                        {canEditRole ? (
                          <select
                            className="rounded-md border border-border bg-surface/60 px-2 py-1 text-[13px]"
                            value={optimisticRoleByUser[m.userId] ?? m.role}
                            aria-label={`Role for ${m.email}`}
                            disabled={roleChangePendingFor === m.userId}
                            onChange={(e) => onRoleChange(m.userId, e.target.value)}
                          >
                            {ROLES.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        ) : (
                          m.role
                        )}
                      </td>
                      <td className={tableDateColumnClass}>
                        <TimeAgo iso={m.joinedAt} />
                      </td>
                      {canManageMembers ? (
                        <td>
                          {!isSelf && !isOnlyOwner ? (
                            <SettingsBtn
                              type="button"
                              variant="default"
                              size="sm"
                              disabled={pending}
                              onClick={() => onRemoveMember(m)}
                              aria-label={`Remove ${m.email}`}
                            >
                              Remove
                            </SettingsBtn>
                          ) : null}
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </TableWrap>
        )}
      </Section>

      {canManageMembers ? (
        <Section title="Pending invites">
          {invites.length === 0 ? (
            <p className="text-sm text-muted-foreground">No pending invites.</p>
          ) : (
            <TableWrap className="border-0 bg-transparent">
              <Table>
                <thead>
                  <tr>
                    <th>Email</th>
                    <th>Role</th>
                    <th className={tableDateColumnClass}>Expires</th>
                    <th className="w-24">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {invites.map((inv) => (
                    <tr key={inv.id}>
                      <td>{inv.email}</td>
                      <td>{inv.role}</td>
                      <td className={tableDateColumnClass}>
                        {new Date(inv.expiresAt).toLocaleDateString()}
                      </td>
                      <td>
                        <SettingsBtn
                          type="button"
                          variant="default"
                          size="sm"
                          disabled={pending}
                          onClick={() => onRevokeInvite(inv)}
                          aria-label={`Revoke invite for ${inv.email}`}
                        >
                          Revoke
                        </SettingsBtn>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </TableWrap>
          )}
        </Section>
      ) : null}
    </div>
  );
}
