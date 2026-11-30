"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type GalleryDeleteButtonProps = {
  itemId: string;
  redirectTo?: string;
  onDeleted?: () => void;
  compact?: boolean;
};

export function GalleryDeleteButton({
  itemId,
  redirectTo,
  onDeleted,
  compact = false,
}: GalleryDeleteButtonProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (busy) return;
    if (!window.confirm("Delete this gallery item? The media will be removed for everyone.")) return;

    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/gallery/${itemId}`, { method: "DELETE" });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(result.error ?? "The item could not be deleted.");
        return;
      }

      onDeleted?.();
      if (redirectTo) {
        router.push(redirectTo);
      }
      router.refresh();
    } catch {
      setError("The item could not be deleted. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className={compact ? "gallery-delete-wrap gallery-delete-wrap--compact" : "gallery-delete-wrap"}>
      <button
        type="button"
        className="gallery-delete"
        onClick={remove}
        disabled={busy}
        aria-label="Delete this gallery item"
      >
        <span aria-hidden="true" className="gallery-delete__mark">×</span>
        {busy ? "Deleting…" : "Delete"}
      </button>
      {error ? <span role="alert" className="gallery-delete__error">{error}</span> : null}
    </span>
  );
}
