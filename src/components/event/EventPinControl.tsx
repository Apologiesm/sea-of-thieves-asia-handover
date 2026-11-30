"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { EventPinRequestStatus } from "@/lib/event/types";

type PinAction = "pin" | "unpin" | "approve" | "reject" | "cancel_request";

type Props = {
  eventId: string;
  isFeatured: boolean;
  requestStatus: EventPinRequestStatus;
  requestedPin: boolean | null;
  isOwnerRole: boolean;
  canRequest: boolean;
  published: boolean;
};

export function EventPinControl({
  eventId,
  isFeatured,
  requestStatus,
  requestedPin,
  isOwnerRole,
  canRequest,
  published,
}: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<PinAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = requestStatus === "pending";
  const requestedLabel = requestedPin ? "pin to the homepage" : "remove the homepage pin";

  if (!isOwnerRole && !canRequest) return null;

  async function run(action: PinAction) {
    setBusy(action);
    setError(null);
    try {
      const response = await fetch(`/api/events/${eventId}/pin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        const messages: Record<string, string> = {
          owner_required: "Only a Guardian can approve a pin request.",
          forbidden: "You cannot change this event's homepage pin.",
          event_not_published: "Publish and approve this event before pinning it.",
          already_pinned: "This event is already pinned.",
          already_unpinned: "This event is not pinned.",
          no_pending_pin_request: "There is no pending request to review.",
          rate_limited: "Too many pin changes. Try again in a few minutes.",
        };
        setError((body?.error && messages[body.error]) || "The pin update failed. Try again.");
        return;
      }
      router.refresh();
    } catch {
      setError("The pin update failed. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-5 rounded-lg border border-border bg-surface-raised/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-content-muted">
          Homepage pin
        </p>
        <span className="text-xs text-content-muted">
          {isFeatured ? "Pinned now" : "Not pinned"}
        </span>
      </div>

      {pending ? (
        <p className="mt-3 text-sm text-content">
          {isOwnerRole
            ? `Guardian approval needed: a request to ${requestedLabel} is waiting.`
            : `Your request to ${requestedLabel} is waiting for Guardian approval.`}
        </p>
      ) : (
        <p className="mt-3 text-sm text-content-muted">
          {isOwnerRole
            ? "You can pin any published event. The newest pin replaces the previous one."
            : "Only a Guardian can pin events. Send a request and a Guardian will review it."}
        </p>
      )}

      {!published ? (
        <p className="mt-3 text-xs leading-relaxed text-content-muted">
          Publish and approve this event before it can be pinned.
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {pending ? (
          isOwnerRole ? (
            <>
              <button
                type="button"
                disabled={busy !== null || !published}
                onClick={() => run("approve")}
                className="inline-flex min-h-10 items-center rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-canvas disabled:opacity-60"
              >
                {busy === "approve" ? "Approving…" : "Approve request"}
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => run("reject")}
                className="inline-flex min-h-10 items-center rounded-lg border border-border px-4 py-2 text-sm font-semibold text-content disabled:opacity-60"
              >
                {busy === "reject" ? "Rejecting…" : "Reject"}
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => run("cancel_request")}
              className="inline-flex min-h-10 items-center rounded-lg border border-border px-4 py-2 text-sm font-semibold text-content disabled:opacity-60"
            >
              {busy === "cancel_request" ? "Cancelling…" : "Cancel request"}
            </button>
          )
        ) : (
          <button
            type="button"
            disabled={busy !== null || !published}
            onClick={() => run(isFeatured ? "unpin" : "pin")}
            className="inline-flex min-h-10 items-center rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-canvas disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? "Saving…" : isOwnerRole
              ? isFeatured
                ? "Remove homepage pin"
                : "Pin to homepage"
              : isFeatured
                ? "Request pin removal"
                : "Request homepage pin"}
          </button>
        )}
      </div>

      {error ? <p className="mt-3 text-xs text-red-300">{error}</p> : null}
    </div>
  );
}
