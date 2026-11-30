"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  notificationKindLabel,
  type NotificationRecord,
} from "@/lib/notifications";

function formatWhen(iso: string): string {
  return (
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "UTC",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso)) + " UTC"
  );
}

export function NotificationsPanel({
  initialNotifications,
}: {
  initialNotifications: NotificationRecord[];
}) {
  const router = useRouter();
  const [notifications, setNotifications] = useState(initialNotifications);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const unread = notifications.filter((item) => !item.read_at).length;

  async function markRead(id: string, refresh = true) {
    setBusy(id);
    setError(null);
    try {
      const response = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(result?.error ?? "Could not mark this notification as read.");
        return;
      }
      const readAt = new Date().toISOString();
      setNotifications((current) =>
        current.map((item) => (item.id === id ? { ...item, read_at: readAt } : item)),
      );
      window.dispatchEvent(new Event("notifications:changed"));
      if (refresh) router.refresh();
    } catch {
      setError("Could not mark this notification as read.");
    } finally {
      setBusy(null);
    }
  }

  async function markAllRead() {
    setBusy("all");
    setError(null);
    try {
      const response = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(result?.error ?? "Could not mark notifications as read.");
        return;
      }
      const readAt = new Date().toISOString();
      setNotifications((current) =>
        current.map((item) => (item.read_at ? item : { ...item, read_at: readAt })),
      );
      window.dispatchEvent(new Event("notifications:changed"));
      router.refresh();
    } catch {
      setError("Could not mark notifications as read.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-content-muted" aria-live="polite">
          {unread > 0 ? `${unread} unread` : "You are all caught up."}
        </p>
        {unread > 0 ? (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void markAllRead()}
            className="min-h-10 rounded-lg border border-border bg-surface-raised px-4 text-sm font-semibold text-content hover:border-brand disabled:opacity-50"
          >
            {busy === "all" ? "Saving..." : "Mark all as read"}
          </button>
        ) : null}
      </div>

      {error ? <p role="alert" className="mt-4 text-sm text-red-300">{error}</p> : null}

      <ul className="mt-5 divide-y divide-border rounded-card border border-border bg-surface">
        {notifications.map((item) => {
          const isUnread = !item.read_at;
          return (
            <li key={item.id} className={`p-4 sm:p-5 ${isUnread ? "bg-brand/5" : ""}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {isUnread ? (
                      <span className="inline-block h-2 w-2 rounded-full bg-brand" aria-label="Unread" />
                    ) : null}
                    <span className="rounded-full border border-border bg-surface-raised px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-content-muted">
                      {notificationKindLabel(item.kind)}
                    </span>
                    <time dateTime={item.created_at} className="text-xs text-content-muted">
                      {formatWhen(item.created_at)}
                    </time>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-content">{item.title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-content-muted">{item.body}</p>
                  {item.href ? (
                    <Link
                      href={item.href}
                      onClick={() => {
                        if (isUnread) void markRead(item.id, false);
                      }}
                      className="mt-3 inline-flex min-h-9 items-center text-sm font-semibold text-brand underline decoration-brand/40 underline-offset-4 hover:text-content"
                    >
                      Open notification
                    </Link>
                  ) : null}
                </div>
                {isUnread ? (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void markRead(item.id)}
                    className="min-h-9 rounded-lg border border-border px-3 text-xs text-content-muted hover:text-content disabled:opacity-50"
                  >
                    {busy === item.id ? "Saving..." : "Mark read"}
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
