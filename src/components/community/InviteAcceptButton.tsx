"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function InviteAcceptButton({ token, eventId }: { token: string; eventId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/community/invites/${encodeURIComponent(token)}/accept`, {
        method: "POST",
      });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(result?.error ?? "Could not accept the invitation.");
        return;
      }
      router.push(`/community/events/${eventId}`);
      router.refresh();
    } catch {
      setError("Could not accept the invitation. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        disabled={busy}
        onClick={accept}
        className="inline-flex min-h-11 items-center justify-center rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-canvas disabled:opacity-50"
      >
        {busy ? "Accepting…" : "Accept helper invitation"}
      </button>
      {error ? <p role="alert" className="mt-3 text-sm text-red-300">{error}</p> : null}
    </div>
  );
}
