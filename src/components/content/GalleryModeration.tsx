"use client";

import { useEffect, useState } from "react";
import type { GalleryItem } from "@/lib/m8/types";
import { providerLabel } from "@/lib/gallery/media";
import { GalleryMedia } from "@/components/gallery/GalleryMedia";
import { GalleryDeleteButton } from "@/components/content/GalleryDeleteButton";
import { reviewGate } from "@/lib/gallery/review";

type GalleryModerationProps = {
  viewerId?: string | null;
  canDeleteAny?: boolean;
};

export function GalleryModeration({ viewerId, canDeleteAny = false }: GalleryModerationProps) {
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reviewed, setReviewed] = useState<Record<string, boolean>>({});
  const [played, setPlayed] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const canDelete = (item: GalleryItem) =>
    Boolean(viewerId && (canDeleteAny || item.uploader_id === viewerId));

  useEffect(() => {
    let active = true;
    fetch("/api/gallery?all=1")
      .then(async (response) => {
        const result = (await response.json()) as { items?: GalleryItem[]; error?: string };
        if (!active) return;
        if (!response.ok) setError(result.error ?? "Could not load queue.");
        else setItems(result.items ?? []);
      })
      .catch(() => {
        if (active) setError("Could not load the review queue.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  async function decide(id: string, status: "approved" | "rejected") {
    setError(null);
    setBusyId(id);
    try {
      const response = await fetch(`/api/gallery/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setError(result.error ?? "That action failed.");
        return;
      }
      setItems((current) => current.filter((item) => item.id !== id));
      setReviewed((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      setPlayed((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
    } catch {
      setError("That action failed. Check your connection and try again.");
    } finally {
      setBusyId(null);
    }
  }

  const alert = error ? (
    <p role="alert" className="gallery-form__alert">{error}</p>
  ) : null;

  if (loading) {
    return <p className="gallery-empty" aria-live="polite">Loading the review queue…</p>;
  }

  if (items.length === 0) {
    return (
      <>
        {alert}
        <div className="gallery-empty paper-panel paper-panel--tan">
          <p className="paper-eyebrow">THE CATCH IS CLEAR</p>
          <h2>No submissions waiting</h2>
          <p>New member link submissions will appear here for review.</p>
        </div>
      </>
    );
  }

  return (
    <>
      {alert}
      <div className="moderation-grid">
      {items.map((item) => {
        const gate = reviewGate(item, { played: Boolean(played[item.id]) });
        return (
        <article className="moderation-card paper-panel paper-panel--gallery" key={item.id}>
          <GalleryMedia
            key={item.id}
            item={item}
            mode="review"
            className="moderation-card__media"
            onPlay={() => setPlayed((current) => ({ ...current, [item.id]: true }))}
          />
          <div className="moderation-card__body">
            <div className="moderation-card__meta">
              <span>{providerLabel(item.provider)}</span>
              <span>{item.media_kind === "video" ? "Video" : "Image"}</span>
              <span>{item.source_type === "link" ? "Link submission" : "Upload"}</span>
            </div>
            <h3>{item.caption || "Untitled submission"}</h3>
            <p>{item.alt_text || "No alt text supplied."}</p>
            <p className="text-xs text-content-muted">
              Submitted by {item.uploader_name || "a Pirate"} on{" "}
              <time dateTime={item.created_at}>
                {new Intl.DateTimeFormat("en-GB", {
                  timeZone: "UTC",
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                }).format(new Date(item.created_at))}{" "}
                UTC
              </time>
            </p>
            {item.media_kind === "video" ? (
              <p className="text-xs text-content-muted">
                Preview the video here. You do not need a separate tab to approve it.
              </p>
            ) : null}
            <label className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-content-muted">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4"
                checked={Boolean(reviewed[item.id])}
                disabled={gate.blocked}
                onChange={(event) =>
                  setReviewed((current) => ({ ...current, [item.id]: event.target.checked }))
                }
              />
              <span>{gate.hint}</span>
            </label>
            <div className="moderation-card__actions">
              <button
                type="button"
                disabled={busyId === item.id || !reviewed[item.id] || gate.blocked}
                onClick={() => decide(item.id, "approved")}
                className="gallery-button"
                title={!reviewed[item.id] || gate.blocked ? gate.hint : undefined}
              >
                {busyId === item.id ? "Saving…" : "Approve"}
              </button>
              <button
                type="button"
                disabled={busyId === item.id}
                onClick={() => decide(item.id, "rejected")}
                className="gallery-button gallery-button--quiet"
              >
                Reject
              </button>
              {canDelete(item) ? (
                <GalleryDeleteButton
                  itemId={item.id}
                  onDeleted={() => setItems((current) => current.filter((entry) => entry.id !== item.id))}
                />
              ) : null}
            </div>
          </div>
        </article>
        );
      })}
      </div>
    </>
  );
}
