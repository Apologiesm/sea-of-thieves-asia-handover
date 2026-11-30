"use client";

import { useMemo, useState } from "react";
import type { EventRosterEntry } from "@/lib/community/types";
import type { RegistrationStatus } from "@/lib/event/types";

type Props = {
  eventId: string;
  initialRoster: EventRosterEntry[];
};

function formatCheckedIn(iso: string | null): string {
  if (!iso) return "Not checked in";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso)) + " UTC";
}

export function EventRosterPanel({ eventId, initialRoster }: Props) {
  const [roster, setRoster] = useState(initialRoster);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return roster;
    return roster.filter((entry) =>
      entry.display_name.toLowerCase().includes(needle) ||
      (entry.sot_gamertag ?? "").toLowerCase().includes(needle),
    );
  }, [query, roster]);

  const registered = roster.filter((entry) => entry.status === "registered").length;
  const waitlisted = roster.filter((entry) => entry.status === "waitlisted").length;
  const checkedIn = roster.filter((entry) => entry.status === "registered" && entry.checked_in_at).length;

  async function change(entry: EventRosterEntry, payload: { status?: RegistrationStatus; checkedIn?: boolean }) {
    const key = `${entry.user_id}:${payload.checkedIn !== undefined ? "checkin" : "status"}`;
    setBusy(key);
    setError(null);

    try {
      const response = await fetch(`/api/community/events/${eventId}/registrations/${entry.user_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(result?.error ?? "Could not update the registration.");
        return;
      }

      setRoster((current) => current.map((row) => {
        if (row.user_id !== entry.user_id) return row;
        if (payload.checkedIn !== undefined) {
          return { ...row, checked_in_at: payload.checkedIn ? new Date().toISOString() : null };
        }
        return {
          ...row,
          status: payload.status ?? row.status,
          checked_in_at: payload.status && payload.status !== "registered" ? null : row.checked_in_at,
        };
      }));
    } catch {
      setError("Could not update the registration. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="roster-heading" className="rounded-card border border-border bg-surface p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="roster-heading" className="text-lg font-semibold text-content">Registration roster</h2>
          <p className="mt-1 text-sm text-content-muted">
            {registered} registered · {waitlisted} waitlisted · {checkedIn} checked in
          </p>
        </div>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name or gamertag"
          aria-label="Search the roster by display name or Sea of Thieves gamertag"
          className="min-h-11 rounded-lg border border-border bg-surface-raised px-3 text-sm text-content placeholder:text-content-muted"
        />
      </div>

      <p className="mt-3 text-xs leading-relaxed text-content-muted">
        Correcting a registration or recording attendance bypasses the public deadline. Each change is audited with your identity.
      </p>

      {error ? <p role="alert" className="mt-3 text-sm text-red-300">{error}</p> : null}

      {filtered.length === 0 ? (
        <p className="mt-5 rounded-lg border border-dashed border-border p-5 text-sm text-content-muted">
          {roster.length === 0 ? "No one has registered yet." : "No Pirate matches that name or gamertag."}
        </p>
      ) : (
        <ul className="mt-5 divide-y divide-border">
          {filtered.map((entry) => {
            const isCheckedIn = Boolean(entry.checked_in_at);
            const checkingKey = `${entry.user_id}:checkin`;
            const statusKey = `${entry.user_id}:status`;
            return (
              <li key={entry.user_id} className="flex flex-wrap items-center gap-3 py-3">
                {entry.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={entry.avatar_url} alt="" className="h-9 w-9 rounded-full border border-border object-cover" />
                ) : (
                  <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface-raised text-xs text-content-muted">
                    {entry.display_name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-content">{entry.display_name}</p>
                  {entry.sot_gamertag ? (
                    <p className="truncate text-xs text-content-muted">{entry.sot_gamertag}</p>
                  ) : null}
                  <p className="mt-0.5 text-xs text-content-muted">
                    {entry.status === "registered"
                      ? formatCheckedIn(entry.checked_in_at)
                      : entry.status === "waitlisted"
                        ? "On the waitlist — not counted toward capacity"
                        : "Registration cancelled"}
                  </p>
                </div>
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${entry.status === "registered" ? "border-brand/40 bg-brand/15 text-content" : entry.status === "waitlisted" ? "border-amber-500/40 bg-amber-500/10 text-amber-200" : "border-border bg-surface-raised text-content-muted"}`}>
                  {entry.status === "registered" ? "Registered" : entry.status === "waitlisted" ? "Waitlisted" : "Cancelled"}
                </span>
                <div className="flex flex-wrap gap-2">
                  {entry.status === "registered" ? (
                    <>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => change(entry, { checkedIn: !isCheckedIn })}
                        className="min-h-10 rounded-lg border border-border px-3 text-xs font-semibold text-content hover:border-brand disabled:opacity-50"
                      >
                        {busy === checkingKey ? "Saving…" : isCheckedIn ? "Undo check-in" : "Check in"}
                      </button>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => change(entry, { status: "cancelled" })}
                        className="min-h-10 rounded-lg border border-border px-3 text-xs text-content-muted hover:text-content disabled:opacity-50"
                      >
                        {busy === statusKey ? "Saving…" : "Cancel registration"}
                      </button>
                    </>
                  ) : entry.status === "waitlisted" ? (
                    <>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => change(entry, { status: "registered" })}
                        className="min-h-10 rounded-lg border border-border px-3 text-xs font-semibold text-content hover:border-brand disabled:opacity-50"
                      >
                        {busy === statusKey ? "Saving…" : "Promote now"}
                      </button>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => change(entry, { status: "cancelled" })}
                        className="min-h-10 rounded-lg border border-border px-3 text-xs text-content-muted hover:text-content disabled:opacity-50"
                      >
                        {busy === statusKey ? "Saving…" : "Remove from waitlist"}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => change(entry, { status: "registered" })}
                      className="min-h-10 rounded-lg border border-border px-3 text-xs font-semibold text-content hover:border-brand disabled:opacity-50"
                    >
                      {busy === statusKey ? "Saving…" : "Restore registration"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
