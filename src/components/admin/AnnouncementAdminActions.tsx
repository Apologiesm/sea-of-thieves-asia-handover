"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AnnouncementAdminActions({
  id,
  title,
}: {
  id: string;
  title: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function removeAnnouncement() {
    if (!window.confirm(`Permanently delete “${title}”? This cannot be undone.`)) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/announcements/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(result.error ?? "Could not delete the announcement.");
        return;
      }
      router.refresh();
    } catch {
      setError("Could not delete the announcement. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <button
        type="button"
        onClick={removeAnnouncement}
        disabled={busy}
        className="inline-flex min-h-11 items-center rounded-lg border border-red-900/60 px-4 py-2 text-sm font-medium text-red-200 transition-colors hover:border-red-700 hover:bg-red-950/40 disabled:cursor-wait disabled:opacity-60"
      >
        {busy ? "Deleting…" : "Delete announcement"}
      </button>
      {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
    </div>
  );
}
