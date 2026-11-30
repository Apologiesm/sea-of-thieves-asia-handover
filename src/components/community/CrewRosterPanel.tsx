"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { EventRecord } from "@/lib/event/types";
import {
  crewMaxTotal,
  groupCrewRoster,
  memberTypeLabel,
  type CrewCandidate,
  type EventCrewGroup,
  type EventCrewMemberType,
  type EventCrewRosterRow,
} from "@/lib/event/crew";
import { CrewMemberPicker } from "@/components/event/CrewMemberPicker";
import { Card } from "@/components/ui/card";

type Props = {
  event: EventRecord;
  initialRoster: EventCrewRosterRow[];
  currentUserId: string;
};

function CrewCard({
  event,
  crew,
  currentUserId,
}: {
  event: EventRecord;
  crew: EventCrewGroup;
  currentUserId: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(crew.name);
  const [memberType, setMemberType] = useState<EventCrewMemberType>("main");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const maxMain = event.crew_main_size ?? 0;
  const maxSubs = event.crew_substitutes_allowed ? event.crew_max_substitutes : 0;
  const maxTotal = crewMaxTotal(event);
  const mainFull = crew.mainCount >= maxMain;
  const subsFull = crew.substituteCount >= maxSubs;
  const registered = crew.status === "registered";
  const waitlisted = crew.status === "waitlisted";
  const active = registered || waitlisted;

  async function call(path: string, method: string, body?: unknown): Promise<boolean> {
    setBusy(path + method);
    setError(null);
    try {
      const response = await fetch(path, {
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

  async function addMember(candidate: CrewCandidate): Promise<boolean> {
    return call(`/api/events/${event.id}/crews/${crew.id}/members`, "POST", {
      userId: candidate.user_id,
      memberType,
    });
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-content">{crew.name}</h3>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs ${registered ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200" : waitlisted ? "border-amber-500/40 bg-amber-500/10 text-amber-200" : "border-border bg-surface-raised text-content-muted"}`}>
              {registered ? "Registered" : waitlisted ? "Waitlisted" : "Withdrawn"}
            </span>
          </div>
          <p className="mt-1 text-xs text-content-muted">
            Captain {crew.captainDisplayName} · {crew.mainCount}/{maxMain} main · {crew.substituteCount}/{maxSubs} substitutes · {crew.mainCount + crew.substituteCount}/{maxTotal} total
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {waitlisted ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void call(`/api/events/${event.id}/crews/${crew.id}`, "PATCH", { status: "registered" })}
              className="min-h-9 rounded-lg border border-brand/50 bg-brand/10 px-3 text-xs font-semibold text-content hover:border-brand disabled:opacity-50"
            >
              Promote crew
            </button>
          ) : null}
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void call(`/api/events/${event.id}/crews/${crew.id}`, "PATCH", {
              status: active ? "cancelled" : "registered",
            })}
            className="min-h-9 rounded-lg border border-border px-3 text-xs text-content-muted hover:text-content disabled:opacity-50"
          >
            {registered ? "Withdraw crew" : waitlisted ? "Remove from waitlist" : "Reinstate crew"}
          </button>
        </div>
      </div>

      {waitlisted ? (
        <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-content-muted">
          This crew is in the waitlist queue and does not count toward event capacity yet.
          It will be promoted automatically when enough spots open, or you can promote it now.
        </p>
      ) : null}

      <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
        {crew.members.map((member) => {
          const isCaptain = member.member_user_id === crew.captainId;
          const checkPath = `/api/events/${event.id}/crews/${crew.id}/members/${member.member_user_id}`;
          return (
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
                    {isCaptain ? <span className="text-[11px] text-brand">Captain</span> : null}
                    {member.member_user_id === currentUserId ? <span className="text-[11px] text-content-muted">You</span> : null}
                  </span>
                  <span className="mt-0.5 flex flex-wrap gap-2 text-[11px] text-content-muted">
                    <span>{memberTypeLabel(member.member_type)}</span>
                    <span>
                      {registered
                        ? member.checked_in_at ? "Checked in" : "Not checked in"
                        : waitlisted ? "Waitlisted" : "Not registered"}
                    </span>
                  </span>
                </span>
              </span>
              <span className="flex flex-wrap gap-1.5">
                {registered ? (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void call(checkPath, "PATCH", { checkedIn: !member.checked_in_at })}
                    className="min-h-9 rounded-lg border border-border px-2.5 text-xs font-semibold text-content hover:border-brand disabled:opacity-50"
                  >
                    {member.checked_in_at ? "Clear check-in" : "Check in"}
                  </button>
                ) : null}
                {!isCaptain ? (
                  <>
                    {active ? (
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void call(checkPath, "PATCH", {
                          memberType: member.member_type === "main" ? "substitute" : "main",
                        })}
                        className="min-h-9 rounded-lg border border-border px-2.5 text-xs text-content-muted hover:text-content disabled:opacity-50"
                      >
                        Make {member.member_type === "main" ? "substitute" : "main"}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void call(checkPath, "DELETE")}
                      className="min-h-9 rounded-lg border border-red-500/30 px-2.5 text-xs text-red-300 disabled:opacity-50"
                    >
                      Remove
                    </button>
                  </>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          value={name}
          onChange={(input) => setName(input.target.value)}
          maxLength={60}
          aria-label="Crew name"
          className="min-h-10 flex-1 rounded-lg border border-border bg-canvas px-3 text-sm text-content outline-none focus:border-brand"
        />
        <button
          type="button"
          disabled={busy !== null || name.trim() === crew.name}
          onClick={() => void call(`/api/events/${event.id}/crews/${crew.id}`, "PATCH", { name: name.trim() })}
          className="min-h-10 rounded-lg border border-border px-3 text-xs font-semibold text-content hover:border-brand disabled:opacity-50"
        >
          Save name
        </button>
      </div>

      {active ? (
        <div className="mt-4 rounded-xl border border-border bg-canvas p-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm text-content">
              Add as
              <select
                value={memberType}
                onChange={(input) => setMemberType(input.target.value as EventCrewMemberType)}
                className="ml-2 min-h-9 rounded-lg border border-border bg-surface px-2 text-sm text-content"
              >
                <option value="main" disabled={mainFull}>Main crew{mainFull ? " (full)" : ""}</option>
                <option value="substitute" disabled={subsFull}>Substitute{subsFull ? " (full)" : ""}</option>
              </select>
            </label>
            <span className="text-xs text-content-muted">Manager correction — this action is audited.</span>
          </div>
          <CrewMemberPicker
            eventId={event.id}
            disabled={busy !== null || (mainFull && subsFull)}
            onSelect={addMember}
          />
        </div>
      ) : (
        <p className="mt-3 text-xs text-content-muted">Reinstate the crew before adding members or checking anyone in.</p>
      )}

      {error ? <p role="alert" className="mt-3 text-sm text-red-300">{error}</p> : null}
    </Card>
  );
}

export function CrewRosterPanel({ event, initialRoster, currentUserId }: Props) {
  const crews = groupCrewRoster(initialRoster);

  if (crews.length === 0) {
    return (
      <Card>
        <h2 className="text-lg font-semibold text-content">Crew roster</h2>
        <p className="mt-2 text-sm text-content-muted">No crews have registered for this event yet.</p>
      </Card>
    );
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-content">Crew roster</h2>
        <p className="mt-1 text-sm text-content-muted">
          Only event organizers, Staff, Guardians, and helpers with registration access can see this workspace. Private profile names are shown as “Crew member”.
        </p>
      </div>
      {crews.map((crew) => (
        <CrewCard key={crew.id} event={event} crew={crew} currentUserId={currentUserId} />
      ))}
    </section>
  );
}
