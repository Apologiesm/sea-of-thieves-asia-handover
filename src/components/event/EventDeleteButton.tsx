"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { fetchJson } from "@/lib/fetch-json";

type Props = {
  eventId: string;
  eventTitle?: string;
  redirectTo?: string;
};

export function EventDeleteButton({ eventId, eventTitle, redirectTo }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (busy) return;
    const label = eventTitle ? `"${eventTitle}"` : "this event";
    if (!window.confirm(`Permanently delete ${label}? RSVPs and related event data will be removed. This cannot be undone.`)) return;

    setBusy(true);
    setError(null);
    try {
      const result = await fetchJson<{ ok?: boolean; warning?: string }>(
        `/api/events/${eventId}`,
        { method: "DELETE" },
      );
      if (!result.ok) {
        setError(
          result.error === "forbidden"
            ? "Only the event creator, a Staff member, or a Guardian can delete it."
            : result.error,
        );
        return;
      }
      if (redirectTo) router.push(redirectTo);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="event-delete-wrap">
      <button type="button" className="event-delete" onClick={remove} disabled={busy} aria-label="Delete this event">
        <span aria-hidden="true">×</span>
        {busy ? "Deleting…" : "Delete event"}
      </button>
      {error ? <span role="alert" className="event-delete__error">{error}</span> : null}
    </span>
  );
}
