"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { EventRecord } from "@/lib/event/types";
import {
  crewMaxTotal,
  groupCrewRoster,
  memberTypeLabel,
  type CrewCandidate,
  type EventCrewMemberType,
  type EventCrewRosterRow,
} from "@/lib/event/crew";
import { CrewMemberPicker } from "@/components/event/CrewMemberPicker";

type Props = {
  event: EventRecord;
  initialRows: EventCrewRosterRow[];
  currentUserId: string | null;
  gamertag: string | null;
  registrationOpen: boolean;
};

export function CrewRegistrationPanel({ event, initialRows, currentUserId, gamertag, registrationOpen }: Props) {
  const router = useRouter();
  const rows = initialRows;
  const [crewName, setCrewName] = useState("");
  const [rename, setRename] = useState(initialRows[0]?.crew_name ?? "");
  const [memberType, setMemberType] = useState<EventCrewMemberType>("main");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const groups = groupCrewRoster(rows);
  const crew = groups[0] ?? null;
  const isCaptain = Boolean(crew && currentUserId === crew.captainId);
  const isMember = Boolean(crew && rows.some((row) => row.member_user_id === currentUserId));
  const maxTotal = crewMaxTotal(event);
  const maxMain = event.crew_main_size ?? 0;
  const maxSubs = event.crew_substitutes_allowed ? event.crew_max_substitutes : 0;
  const mainFull = Boolean(crew && crew.mainCount >= maxMain);
  const subsFull = Boolean(crew && crew.substituteCount >= maxSubs);
  const canCaptainEdit = isCaptain && registrationOpen && (crew.status === "registered" || crew.status === "waitlisted");
  const hasGamertag = Boolean(gamertag?.trim());

  async function call(url: string, method: string, body?: unknown): Promise<boolean> {
    setBusy(url);
    setError(null);
    try {
      const response = await fetch(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Could not update the crew.");
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setError("Could not update the crew. Check your connection and try again.");
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function createCrew() {
    const name = crewName.trim();
    if (!name) {
      setError("Give your crew a name.");
      return;
    }
    const created = await call(`/api/events/${event.id}/crews`, "POST", { name });
    if (created) {
      setCrewName("");
      setRename(name);
    }
  }

  async function addMember(candidate: CrewCandidate): Promise<boolean> {
    if (!crew) return false;
    return call(`/api/events/${event.id}/crews/${crew.id}/members`, "POST", {
      userId: candidate.user_id,
      memberType,
    });
  }

  if (!currentUserId) {
    return (
      <p className="text-sm text-content-muted">
        Sign in to register or view your crew for this event.
      </p>
    );
  }

  if (!crew) {
    if (!registrationOpen) {
      return (
        <p className="text-sm text-content-muted">
          Crew registration is closed for this event. Contact the event organizer, Staff, or an authorized helper if you need a correction.
        </p>
      );
    }
    if (!hasGamertag) {
      return (
        <div role="note" className="rounded-lg border border-brand/40 bg-brand/10 p-4">
          <p className="text-sm font-medium text-content">
            Add a Sea of Thieves gamertag before you register a crew.
          </p>
          <p className="mt-1 text-sm leading-relaxed text-content-muted">
            Crew rosters show each member&apos;s display name and gamertag. Add
            yours in profile settings first.
          </p>
          <Link
            href="/settings"
            className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-border bg-surface-raised px-4 text-sm font-semibold text-content hover:border-brand"
          >
            Add gamertag
          </Link>
        </div>
      );
    }
    return (
      <div>
        <label className="block text-sm font-medium text-content">
          Crew name
          <input
            value={crewName}
            onChange={(input) => setCrewName(input.target.value)}
            maxLength={60}
            placeholder="e.g. The Salty Few"
            className="mt-1.5 w-full rounded-lg border border-border bg-canvas px-3 py-2.5 text-sm text-content outline-none focus:border-brand"
          />
        </label>
        <p className="mt-2 text-xs leading-relaxed text-content-muted">
          You become the captain and count as one main crew member. Main crew: up to {maxMain}. Substitutes: up to {maxSubs}. Maximum total: {maxTotal}.
        </p>
        <p className="mt-2 text-xs leading-relaxed text-content-muted">
          Your display name, gamertag, and crew role will appear on this event&apos;s public roster. Your avatar appears only if you enabled it in profile settings.
        </p>
        <p className="mt-2 text-xs leading-relaxed text-content-muted">
          If the event is already full, your crew joins the waitlist automatically.
        </p>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void createCrew()}
          className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-canvas disabled:opacity-60"
        >
          {busy ? "Registering…" : "Register crew"}
        </button>
        {error ? <p role="alert" className="mt-3 text-sm text-red-300">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold text-content">{crew.name}</h3>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs ${crew.status === "registered" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200" : crew.status === "waitlisted" ? "border-amber-500/40 bg-amber-500/10 text-amber-200" : "border-border bg-surface-raised text-content-muted"}`}>
              {crew.status === "registered" ? "Registered" : crew.status === "waitlisted" ? "Waitlisted" : "Withdrawn"}
            </span>
          </div>
          <p className="mt-1 text-xs text-content-muted">
            {crew.mainCount}/{maxMain} main · {crew.substituteCount}/{maxSubs} substitutes · {crew.mainCount + crew.substituteCount}/{maxTotal} total
          </p>
        </div>
        {isCaptain ? (
          <span className="rounded-full border border-brand/40 bg-brand/10 px-2.5 py-0.5 text-xs font-semibold text-brand">Captain</span>
        ) : isMember ? (
          <span className="rounded-full border border-border bg-surface-raised px-2.5 py-0.5 text-xs text-content-muted">Crew member</span>
        ) : null}
      </div>

      {crew.status === "waitlisted" ? (
        <div role="status" className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-4">
          <p className="text-sm font-semibold text-content">Your crew is on the waitlist.</p>
          <p className="mt-1 text-sm leading-relaxed text-content-muted">
            The event is full. We&apos;ll notify every member if enough spots open,
            in crew order. You can keep building the roster while you wait.
          </p>
        </div>
      ) : null}

      {!hasGamertag ? (
        <div role="note" className="rounded-lg border border-brand/40 bg-brand/10 p-4">
          <p className="text-sm font-medium text-content">
            Add a Sea of Thieves gamertag to complete this crew roster.
          </p>
          <p className="mt-1 text-sm leading-relaxed text-content-muted">
            You can withdraw, rename, or leave, but new members cannot be added
            until your gamertag is set.
          </p>
          <Link
            href="/settings"
            className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-border bg-surface-raised px-4 text-sm font-semibold text-content hover:border-brand"
          >
            Add gamertag
          </Link>
        </div>
      ) : null}

      <p className="text-xs leading-relaxed text-content-muted">
        Your display name, gamertag, crew name, and crew role appear on this event&apos;s public roster. Your avatar appears only if you enabled it in profile settings.
      </p>

      {crew.status === "registered" ? (
        <p className="text-xs leading-relaxed text-content-muted">
          Registration is confirmed. Each member receives an in-app confirmation,
          a reminder before registration closes, and a reminder before the event.
        </p>
      ) : null}

      <ul className="divide-y divide-border rounded-xl border border-border">
        {crew.members.map((member) => (
          <li key={member.member_user_id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
            <span className="flex min-w-0 items-center gap-2">
              {member.member_avatar_url ? (
                <img src={member.member_avatar_url} alt="" className="h-9 w-9 rounded-full border border-border object-cover" />
              ) : (
                <span className="grid h-9 w-9 place-items-center rounded-full border border-border bg-surface-raised text-xs text-content-muted">
                  {member.member_display_name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-1.5 text-sm text-content">
                  <span className="truncate">{member.member_display_name}</span>
                  {member.member_user_id === crew.captainId ? <span className="text-[11px] text-brand">Captain</span> : null}
                  {member.member_user_id === currentUserId ? <span className="text-[11px] text-content-muted">You</span> : null}
                </span>
                <span className="mt-0.5 flex flex-wrap gap-2 text-[11px] text-content-muted">
                  <span>{memberTypeLabel(member.member_type)}</span>
                  {member.checked_in_at ? <span className="text-emerald-300">Checked in</span> : null}
                </span>
              </span>
            </span>
            {canCaptainEdit && member.member_user_id !== crew.captainId ? (
              <span className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void call(
                    `/api/events/${event.id}/crews/${crew.id}/members/${member.member_user_id}`,
                    "PATCH",
                    { memberType: member.member_type === "main" ? "substitute" : "main" },
                  )}
                  className="min-h-9 rounded-lg border border-border px-2.5 text-xs text-content-muted hover:text-content disabled:opacity-50"
                >
                  Make {member.member_type === "main" ? "substitute" : "main"}
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void call(
                    `/api/events/${event.id}/crews/${crew.id}/members/${member.member_user_id}`,
                    "DELETE",
                  )}
                  className="min-h-9 rounded-lg border border-red-500/30 px-2.5 text-xs text-red-300 disabled:opacity-50"
                >
                  Remove
                </button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>

      {isCaptain && registrationOpen ? (
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={rename}
            onChange={(input) => setRename(input.target.value)}
            maxLength={60}
            className="min-h-10 flex-1 rounded-lg border border-border bg-canvas px-3 text-sm text-content outline-none focus:border-brand"
            aria-label="Crew name"
          />
          <button
            type="button"
            disabled={busy !== null || rename.trim() === crew.name}
            onClick={() => void call(`/api/events/${event.id}/crews/${crew.id}`, "PATCH", { name: rename.trim() })}
            className="min-h-10 rounded-lg border border-border px-3 text-xs font-semibold text-content hover:border-brand disabled:opacity-50"
          >
            Save name
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void call(`/api/events/${event.id}/crews/${crew.id}`, "PATCH", {
              status: crew.status === "registered" || crew.status === "waitlisted" ? "cancelled" : "registered",
            })}
            className="min-h-10 rounded-lg border border-border px-3 text-xs text-content-muted hover:text-content disabled:opacity-50"
          >
            {crew.status === "registered" ? "Withdraw crew" : crew.status === "waitlisted" ? "Leave waitlist" : "Reinstate crew"}
          </button>
        </div>
      ) : null}

      {isCaptain && registrationOpen && (crew.status === "registered" || crew.status === "waitlisted") && hasGamertag ? (
        <div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm text-content">
              Add as
              <select
                value={memberType}
                onChange={(input) => setMemberType(input.target.value as EventCrewMemberType)}
                className="ml-2 min-h-9 rounded-lg border border-border bg-canvas px-2 text-sm text-content"
              >
                <option value="main" disabled={mainFull}>Main crew{mainFull ? " (full)" : ""}</option>
                <option value="substitute" disabled={subsFull}>Substitute{subsFull ? " (full)" : ""}</option>
              </select>
            </label>
          </div>
          <CrewMemberPicker
            eventId={event.id}
            disabled={busy !== null || (mainFull && subsFull)}
            onSelect={addMember}
          />
        </div>
      ) : null}

      {!registrationOpen ? (
        <p className="text-xs leading-relaxed text-content-muted">
          The roster can no longer be changed after the deadline. Ask the event organizer, Staff, or an authorized helper for a correction.
        </p>
      ) : null}

      {isMember && !isCaptain && registrationOpen ? (
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void call(`/api/events/${event.id}/crews/${crew.id}/leave`, "POST")}
          className="min-h-10 rounded-lg border border-red-500/30 px-3 text-xs font-semibold text-red-300 disabled:opacity-50"
        >
          Leave crew
        </button>
      ) : null}

      {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
    </div>
  );
}
