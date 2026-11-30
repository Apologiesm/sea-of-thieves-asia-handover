"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { EventRecord } from "@/lib/event/types";

type Props = {
  events: EventRecord[];
  requesters: Record<string, string>;
};

export function EventPinQueue({ events, requesters }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function resolve(eventId: string, action: "approve" | "reject") {
    setBusy(eventId + ":" + action);
    setError(null);
    try {
      const response = await fetch(`/api/events/${eventId}/pin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(body?.error ?? "The pin request could not be updated.");
        return;
      }
      router.refresh();
    } catch {
      setError("The pin request could not be updated. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="pin-requests-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="paper-eyebrow">Guardian approval</p>
          <h2 id="pin-requests-title" className="mt-1 text-lg font-semibold text-content">
            Homepage pin requests
          </h2>
        </div>
        <span className="text-xs text-content-muted">Only you can approve these.</span>
      </div>

      {events.length === 0 ? (
        <p className="mt-3 rounded-lg border border-border bg-surface-raised/40 p-4 text-sm text-content-muted">
          No pin requests are waiting. Staff and event-author requests will appear here.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {events.map((event) => {
            const requestedPin = Boolean(event.pin_requested_pin);
            const requester = event.pin_requested_by
              ? requesters[event.pin_requested_by] ?? "A community member"
              : "A community member";
            return (
              <article
                key={event.id}
                className="rounded-lg border border-border bg-surface-raised/40 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-content-muted">
                      {requestedPin ? "Requested pin" : "Requested unpin"}
                    </p>
                    <Link
                      href={`/events/${event.id}`}
                      className="mt-1 inline-block text-base font-semibold text-content underline-offset-4 hover:underline"
                    >
                      {event.title}
                    </Link>
                    <p className="mt-1 text-xs text-content-muted">Requested by {requester}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => resolve(event.id, "approve")}
                      className="inline-flex min-h-10 items-center rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-canvas disabled:opacity-60"
                    >
                      {busy === event.id + ":approve" ? "Approving…" : "Approve"}
                    </button>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => resolve(event.id, "reject")}
                      className="inline-flex min-h-10 items-center rounded-lg border border-border px-4 py-2 text-sm font-semibold text-content disabled:opacity-60"
                    >
                      {busy === event.id + ":reject" ? "Rejecting…" : "Reject"}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {error ? <p className="mt-3 text-xs text-red-300">{error}</p> : null}
    </section>
  );
}
