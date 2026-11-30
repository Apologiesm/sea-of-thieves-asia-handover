"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { nextBoundaryMs } from "@/lib/time/next-boundary";

const MAX_REFRESH_DELAY_MS = 6 * 60 * 60 * 1000;

type Props = {
  /** Every start and end timestamp that can change the official or live board. */
  timestamps: Array<string | null | undefined>;
};

/**
 * Refresh the server-rendered event data when a real event boundary passes.
 *
 * Realtime only reports database writes; an event becoming live at 17:00 is a
 * clock change, not a write. This timer closes that gap within about a second.
 * A six-hour ceiling also refreshes long-lived pages, so a forgotten tab does
 * not drift for days.
 */
export function EventBoundaryRefresh({ timestamps }: Props) {
  const router = useRouter();

  useEffect(() => {
    const now = Date.now();
    const boundary = nextBoundaryMs(timestamps, now);
    const wait = boundary === null ? MAX_REFRESH_DELAY_MS : Math.min(MAX_REFRESH_DELAY_MS, boundary - now + 1200);
    if (wait < 1000) return;

    const timer = window.setTimeout(() => router.refresh(), wait);
    return () => window.clearTimeout(timer);
  }, [router, timestamps]);

  return null;
}
