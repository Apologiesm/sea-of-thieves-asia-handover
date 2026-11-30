"use client";

import { useState } from "react";
import { PermissionPicker } from "@/components/community/PermissionPicker";
import {
  ALL_EVENT_HELPER_PERMISSIONS,
  PERMISSION_LABELS,
  type EventHelperPermission,
} from "@/lib/community/permissions";
import type { EventHelper, EventHelperInvite, EventHelperInviteState } from "@/lib/community/types";

type Props = {
  eventId: string;
  currentUserId: string;
  initialHelpers: EventHelper[];
  initialInvites: EventHelperInvite[];
  permissions: EventHelperPermission[];
  isCreator: boolean;
  isStaff: boolean;
};

const INVITE_STATE_LABELS: Record<EventHelperInviteState, string> = {
  active: "Waiting to be used",
  accepted: "Accepted",
  revoked: "Revoked",
  expired: "Expired",
};

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

export function HelperManagementPanel({
  eventId,
  currentUserId,
  initialHelpers,
  initialInvites,
  permissions,
  isCreator,
  isStaff,
}: Props) {
  const privileged = isCreator || isStaff;
  const grantable = privileged
    ? ALL_EVENT_HELPER_PERMISSIONS
    : permissions.filter((permission) => permission !== "manage_helpers");

  const [helpers, setHelpers] = useState(initialHelpers);
  const [invites, setInvites] = useState(initialInvites);
  const [selectedPermissions, setSelectedPermissions] = useState<EventHelperPermission[]>(
    grantable.includes("manage_registrations") ? ["manage_registrations"] : grantable.slice(0, 1),
  );
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [draftPermissions, setDraftPermissions] = useState<EventHelperPermission[]>([]);

  function canEditHelper(helper: EventHelper): boolean {
    if (helper.user_id === currentUserId) return false;
    if (privileged) return true;
    if (helper.permissions.includes("manage_helpers")) return false;
    return helper.permissions.every((permission) => grantable.includes(permission));
  }

  async function createInvite() {
    if (selectedPermissions.length === 0) {
      setError("Choose at least one permission for the invitation.");
      return;
    }
    setBusy("invite");
    setError(null);
    try {
      const response = await fetch(`/api/community/events/${eventId}/helper-invites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: selectedPermissions }),
      });
      const result = (await response.json().catch(() => null)) as {
        error?: string;
        invite?: { id: string; url: string; expiresAt: string; permissions: EventHelperPermission[] };
      } | null;
      if (!response.ok || !result?.invite) {
        setError(result?.error ?? "Could not create the invitation.");
        return;
      }
      setInviteUrl(result.invite.url);
      setCopied(false);
      setInvites((current) => [
        {
          id: result.invite!.id,
          created_by: currentUserId,
          permissions: result.invite!.permissions,
          expires_at: result.invite!.expiresAt,
          accepted_at: null,
          accepted_by: null,
          revoked_at: null,
          created_at: new Date().toISOString(),
          state: "active",
        },
        ...current,
      ]);
    } catch {
      setError("Could not create the invitation. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  async function copyInvite() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
    } catch {
      setError("Could not copy the link. Select the link and copy it manually.");
    }
  }

  async function revokeInvite(invite: EventHelperInvite) {
    setBusy(`invite:${invite.id}`);
    setError(null);
    try {
      const response = await fetch(`/api/community/events/${eventId}/helper-invites/${invite.id}`, {
        method: "DELETE",
      });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(result?.error ?? "Could not revoke the invitation.");
        return;
      }
      setInvites((current) => current.map((row) =>
        row.id === invite.id
          ? { ...row, state: "revoked" as const, revoked_at: new Date().toISOString() }
          : row,
      ));
    } catch {
      setError("Could not revoke the invitation. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  async function changeStatus(helper: EventHelper, status: "active" | "revoked") {
    setBusy(`helper:${helper.user_id}:${status}`);
    setError(null);
    try {
      const response = await fetch(`/api/community/events/${eventId}/helpers/${helper.user_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(result?.error ?? "Could not update the helper.");
        return;
      }
      setHelpers((current) => current.map((row) => row.user_id === helper.user_id ? { ...row, status } : row));
      if (status === "revoked") setEditingUserId(null);
    } catch {
      setError("Could not update the helper. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  function startEditing(helper: EventHelper) {
    setEditingUserId(helper.user_id);
    setDraftPermissions(helper.permissions.filter((permission) => grantable.includes(permission)));
    setError(null);
  }

  async function savePermissions(helper: EventHelper) {
    if (draftPermissions.length === 0) {
      setError("Choose at least one permission for the helper.");
      return;
    }
    setBusy(`helper:${helper.user_id}:permissions`);
    setError(null);
    try {
      const response = await fetch(`/api/community/events/${eventId}/helpers/${helper.user_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: draftPermissions }),
      });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(result?.error ?? "Could not update the helper permissions.");
        return;
      }
      setHelpers((current) => current.map((row) =>
        row.user_id === helper.user_id ? { ...row, permissions: draftPermissions } : row,
      ));
      setEditingUserId(null);
    } catch {
      setError("Could not update the helper permissions. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  const activeInvites = invites.filter((invite) => invite.state === "active");
  const pastInvites = invites.filter((invite) => invite.state !== "active");

  return (
    <section aria-labelledby="helpers-heading" className="rounded-card border border-border bg-surface p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="helpers-heading" className="text-lg font-semibold text-content">Event helpers</h2>
          <p className="mt-1 text-sm text-content-muted">
            Helpers get only the permissions you grant, and only for this event.
          </p>
        </div>
        <span className="rounded-full border border-border bg-surface-raised px-2.5 py-0.5 text-xs text-content-muted">
          {helpers.filter((helper) => helper.status === "active").length} active
        </span>
      </div>

      {error ? <p role="alert" className="mt-3 text-sm text-red-300">{error}</p> : null}

      <div className="mt-6 rounded-lg border border-border bg-surface-raised/40 p-4">
        <h3 className="text-sm font-semibold text-content">Invite a helper</h3>
        <p className="mt-1 text-xs leading-relaxed text-content-muted">
          The link is shown once, works once, and expires in 7 days. You never need to share a password.
        </p>
        {grantable.length === 0 ? (
          <p className="mt-3 text-sm text-content-muted">You have no permissions that can be granted.</p>
        ) : (
          <>
            <div className="mt-3">
              <PermissionPicker
                idPrefix="invite-permissions"
                options={grantable}
                value={selectedPermissions}
                onChange={setSelectedPermissions}
                disabled={busy !== null}
              />
            </div>
            <button
              type="button"
              disabled={busy !== null || selectedPermissions.length === 0}
              onClick={createInvite}
              className="mt-3 inline-flex min-h-11 items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-canvas disabled:opacity-50"
            >
              {busy === "invite" ? "Creating…" : "Create one-time invitation"}
            </button>
          </>
        )}

        {inviteUrl ? (
          <div className="mt-4 rounded-lg border border-brand/40 bg-brand/10 p-3">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-content-muted">
              Copy this link now. It will not be shown again.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                readOnly
                value={inviteUrl}
                onFocus={(event) => event.currentTarget.select()}
                aria-label="One-time helper invitation link"
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 text-xs text-content"
              />
              <button
                type="button"
                onClick={copyInvite}
                className="min-h-11 rounded-lg border border-border px-4 text-sm font-semibold text-content hover:border-brand"
              >
                {copied ? "Copied" : "Copy link"}
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="mt-6">
        <h3 className="text-sm font-semibold text-content">Current helpers</h3>
        {helpers.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-border p-4 text-sm text-content-muted">
            No helpers yet. The event creator always keeps full access.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {helpers.map((helper) => {
              const editing = editingUserId === helper.user_id;
              const editable = canEditHelper(helper);
              const isSelf = helper.user_id === currentUserId;
              const isManager = helper.permissions.includes("manage_helpers");
              return (
                <li key={helper.user_id} className="rounded-lg border border-border p-3">
                  <div className="flex flex-wrap items-center gap-3">
                    {helper.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={helper.avatar_url} alt="" className="h-9 w-9 rounded-full border border-border object-cover" />
                    ) : (
                      <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface-raised text-xs text-content-muted">
                        {helper.display_name.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-content">
                        {helper.display_name}{isSelf ? " (you)" : ""}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {helper.permissions.map((permission) => (
                          <span key={permission} className="rounded-full border border-border bg-surface-raised px-2 py-0.5 text-xs text-content-muted">
                            {PERMISSION_LABELS[permission]}
                          </span>
                        ))}
                      </div>
                    </div>
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${helper.status === "active" ? "border-brand/40 bg-brand/15 text-content" : "border-border bg-surface-raised text-content-muted"}`}>
                      {helper.status === "active" ? "Active" : "Access removed"}
                    </span>
                  </div>

                  {!editable ? (
                    <p className="mt-2 text-xs text-content-muted">
                      {isSelf
                        ? "You cannot change your own helper assignment."
                        : isManager
                          ? "Only the event creator, Staff, or a Guardian can change another helper manager."
                          : "Only the event creator, Staff, or a Guardian can change permissions you do not hold."}
                    </p>
                  ) : null}

                  {editing ? (
                    <div className="mt-3">
                      <PermissionPicker
                        idPrefix={`helper-${helper.user_id}`}
                        options={grantable}
                        value={draftPermissions}
                        onChange={setDraftPermissions}
                        disabled={busy !== null}
                      />
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => savePermissions(helper)}
                          className="min-h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-canvas disabled:opacity-50"
                        >
                          {busy === `helper:${helper.user_id}:permissions` ? "Saving…" : "Save permissions"}
                        </button>
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => setEditingUserId(null)}
                          className="min-h-10 rounded-lg border border-border px-4 text-sm text-content-muted hover:text-content disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {helper.status === "active" ? (
                        <>
                          {editable ? (
                            <button
                              type="button"
                              disabled={busy !== null}
                              onClick={() => startEditing(helper)}
                              className="min-h-10 rounded-lg border border-border px-3 text-xs font-semibold text-content hover:border-brand disabled:opacity-50"
                            >
                              Edit permissions
                            </button>
                          ) : null}
                          {editable ? (
                            <button
                              type="button"
                              disabled={busy !== null}
                              onClick={() => changeStatus(helper, "revoked")}
                              className="min-h-10 rounded-lg border border-border px-3 text-xs text-content-muted hover:text-content disabled:opacity-50"
                            >
                              {busy === `helper:${helper.user_id}:revoked` ? "Removing…" : "Remove access"}
                            </button>
                          ) : null}
                        </>
                      ) : editable ? (
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => changeStatus(helper, "active")}
                          className="min-h-10 rounded-lg border border-border px-3 text-xs font-semibold text-content hover:border-brand disabled:opacity-50"
                        >
                          {busy === `helper:${helper.user_id}:active` ? "Reinstating…" : "Reinstate access"}
                        </button>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="mt-6">
        <h3 className="text-sm font-semibold text-content">Invitations</h3>
        {invites.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-border p-4 text-sm text-content-muted">
            No invitations have been created.
          </p>
        ) : (
          <div className="mt-3 space-y-4">
            {[{ label: "Open invitations", rows: activeInvites }, { label: "Past invitations", rows: pastInvites }].map((group) => (
              group.rows.length === 0 ? null : (
                <div key={group.label}>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-content-muted">{group.label}</p>
                  <ul className="mt-2 space-y-2">
                    {group.rows.map((invite) => (
                      <li key={invite.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                        <span className="text-content-muted">{formatDate(invite.created_at)}</span>
                        <span className="text-content-muted">·</span>
                        <span className="text-content-muted">{INVITE_STATE_LABELS[invite.state]}</span>
                        <span className="text-content-muted">·</span>
                        <span className="text-content-muted">Expires {formatDate(invite.expires_at)}</span>
                        <span className="flex flex-wrap gap-1">
                          {invite.permissions.map((permission) => (
                            <span key={permission} className="rounded-full border border-border bg-surface-raised px-2 py-0.5 text-content-muted">
                              {PERMISSION_LABELS[permission]}
                            </span>
                          ))}
                        </span>
                        {invite.state === "active" ? (
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => revokeInvite(invite)}
                            className="ml-auto min-h-9 rounded-lg border border-border px-3 text-xs text-content-muted hover:text-content disabled:opacity-50"
                          >
                            {busy === `invite:${invite.id}` ? "Revoking…" : "Revoke"}
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              )
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
