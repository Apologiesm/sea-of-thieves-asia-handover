"use client";

import Link from "next/link";
import { useState } from "react";
import type { RegistrationStatus } from "@/lib/event/types";

type RegistrationResponse = {
  error?: string;
  status?: RegistrationStatus;
};

export function RegistrationControl({
  eventId,
  eventTitle,
  initial,
  gamertag,
}: {
  eventId: string;
  eventTitle: string;
  initial: RegistrationStatus | null;
  gamertag: string | null;
}) {
  const [status, setStatus] = useState<RegistrationStatus | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hasGamertag = Boolean(gamertag?.trim());
  const confirmed = status === "registered" || status === "waitlisted";

  async function change(next: RegistrationStatus) {
    setBusy(true);
    setError(null);

    try {
      const response = await fetch(`/api/events/${eventId}/registration`, {
        method: next === "registered" ? "POST" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      const result = (await response.json()) as RegistrationResponse;

      if (!response.ok) {
        setError(result.error ?? "Could not update your registration.");
        return;
      }

      setStatus(
        result.status === "registered" || result.status === "waitlisted"
          ? result.status
          : next,
      );
    } catch {
      setError("Could not update your registration.");
    } finally {
      setBusy(false);
    }
  }

  if (!hasGamertag && !confirmed) {
    return (
      <div role="note" className="rounded-lg border border-brand/40 bg-brand/10 p-4">
        <p className="text-sm font-medium text-content">
          Add a Sea of Thieves gamertag before you register.
        </p>
        <p className="mt-1 text-sm leading-relaxed text-content-muted">
          Event rosters show your display name and gamertag. You can add or change
          your gamertag in profile settings.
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
      {status === "registered" ? (
        <div role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4">
          <p className="text-sm font-semibold text-content">
            You&apos;re confirmed for {eventTitle}.
          </p>
          <p className="mt-1 text-sm leading-relaxed text-content-muted">
            A confirmation is saved in{" "}
            <Link href="/notifications" className="underline decoration-brand/60 underline-offset-2 hover:text-content">
              Notifications
            </Link>
            . We&apos;ll also send an in-app reminder before registration closes and
            before the event starts.
          </p>
        </div>
      ) : null}

      {status === "waitlisted" ? (
        <div role="status" className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-4">
          <p className="text-sm font-semibold text-content">
            You&apos;re on the waitlist for {eventTitle}.
          </p>
          <p className="mt-1 text-sm leading-relaxed text-content-muted">
            The event is full. We&apos;ll notify you if a spot opens, and you can
            leave the waitlist at any time.
          </p>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {confirmed ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => change("cancelled")}
            className="min-h-11 rounded-lg border border-border px-4 text-sm text-content-muted hover:text-content disabled:opacity-50"
          >
            {busy
              ? "Saving..."
              : status === "waitlisted"
                ? "Leave waitlist"
                : "Cancel registration"}
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => change("registered")}
            className="min-h-11 rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-canvas disabled:opacity-50"
          >
            {busy ? "Saving..." : status === "cancelled" ? "Register again" : "Register"}
          </button>
        )}
      </div>

      <p className="mt-3 text-xs leading-relaxed text-content-muted">
        Your display name and gamertag appear on this event&apos;s public roster.
        Your avatar appears only if you enabled it in profile settings. Email and
        Discord details are never shown on event rosters.
      </p>
      {error ? <p role="alert" className="mt-3 text-sm text-red-300">{error}</p> : null}
    </div>
  );
}
