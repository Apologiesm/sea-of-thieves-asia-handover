"use client";

import { useState } from "react";
import { EventCover } from "@/components/event/EventCover";
import type { EventRecord, EventReviewStatus } from "@/lib/event/types";
import { formatDateTime } from "@/lib/event/time";

export function EventReviewQueue({
  initialEvents,
  currentUserId,
  isOwner = false,
}: {
  initialEvents: EventRecord[];
  currentUserId: string;
  isOwner?: boolean;
}) {
  const [events, setEvents] = useState<EventRecord[]>(initialEvents);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/events", { cache: "no-store" });
      const result = (await response.json().catch(() => ({}))) as {
        events?: EventRecord[];
        error?: string;
      };
      if (!response.ok) throw new Error(result.error ?? "Could not load events awaiting review.");
      setEvents(result.events ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load events awaiting review.");
    } finally {
      setLoading(false);
    }
  }

  async function decide(event: EventRecord, reviewStatus: Extract<EventReviewStatus, "approved" | "rejected">) {
    if (event.created_by === currentUserId && !isOwner) {
      setError("You cannot review an event you created.");
      return;
    }
    setBusyId(event.id);
    setError(null);
    try {
      const response = await fetch("/api/admin/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: event.id, reviewStatus }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(
          result.error === "cannot_review_own_event"
            ? "You cannot review an event you created."
            : result.error ?? "Could not save the review decision.",
        );
      }
      setEvents((current) => current.filter((item) => item.id !== event.id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the review decision.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="grid gap-4" aria-labelledby="event-review-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="paper-eyebrow">COMMUNITY EVENT SUBMISSIONS</p>
          <h2 id="event-review-title" className="mt-1 text-2xl text-content">Awaiting review</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-content-muted">
            Check dates, details and links before approving. Only approved and published events appear on the public calendar.
          </p>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={loading} className="min-h-11 rounded-lg border border-border px-4 text-sm text-content hover:border-brand disabled:opacity-60">
          {loading ? "Refreshing…" : "Refresh queue"}
        </button>
      </div>
      {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
      {loading ? <p className="text-sm text-content-muted">Loading submissions…</p> : null}
      {!loading && events.length === 0 ? (
        <div className="rounded-card border border-border bg-surface/60 p-6">
          <p className="text-sm text-content-muted">No community events are waiting for review.</p>
        </div>
      ) : null}
      {events.map((event) => {
        const isOwn = event.created_by === currentUserId && !isOwner;
        return (
        <article key={event.id} className="rounded-card border border-border bg-surface p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-wider text-content-muted">{event.event_type?.replaceAll("_", " ") ?? "Community event"} · {event.review_status}</p>
              <h3 className="mt-1 text-xl text-content">{event.title}</h3>
              <p className="mt-2 text-sm text-content-muted">
                {formatDateTime(event.starts_at, event.timezone)}
                {event.timezone ? ` · ${event.timezone}` : ""}
                {event.region ? ` · ${event.region}` : ""}
              </p>
            </div>
            <a href={`/events/${event.id}`} className="inline-flex min-h-11 items-center text-sm text-content underline underline-offset-4">Preview event</a>
          </div>
          {event.description ? <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-content-muted">{event.description}</p> : null}
          <EventCover
            url={event.image_url}
            title={event.title}
            controls
            className="mt-4 max-h-64 max-w-full rounded-md object-contain"
          />
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {isOwn ? (
              <p className="w-full rounded-lg border border-border bg-surface-raised/40 p-3 text-sm text-content-muted">
                You created this event, so you cannot approve or reject it. Another Staff member or Guardian must review it.
              </p>
            ) : null}
            <button type="button" onClick={() => void decide(event, "approved")} disabled={busyId === event.id || isOwn} className="min-h-11 rounded-lg bg-brand px-4 text-sm font-semibold text-canvas hover:bg-brand-strong disabled:opacity-60">
              {busyId === event.id ? "Saving…" : "Approve and publish"}
            </button>
            <button type="button" onClick={() => void decide(event, "rejected")} disabled={busyId === event.id || isOwn} className="min-h-11 rounded-lg border border-border px-4 text-sm text-content hover:border-brand disabled:opacity-60">
              Reject submission
            </button>
            <span className="ml-auto text-xs text-content-muted">Current visibility: {event.status}</span>
          </div>
        </article>
        );
      })}
    </section>
  );
}
