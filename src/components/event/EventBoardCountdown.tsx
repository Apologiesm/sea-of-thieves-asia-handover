"use client";

import { useEffect, useState } from "react";

type Props = {
  startsAt: string;
  endsAt: string | null;
  initialLive: boolean;
};

function parts(target: number, now: number) {
  const diff = Math.max(0, target - now);
  return {
    days: Math.floor(diff / 86_400_000),
    hours: Math.floor((diff % 86_400_000) / 3_600_000),
    minutes: Math.floor((diff % 3_600_000) / 60_000),
    seconds: Math.floor((diff % 60_000) / 1_000),
  };
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

/**
 * One-line clock for the compact event board.
 *
 * The absolute timestamps decide what is live; this is only the ticking
 * display, so a row can move from "Starts in" to "Ends in" without a reload.
 */
export function EventBoardCountdown({ startsAt, endsAt, initialLive }: Props) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const first = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, []);

  if (now === null) {
    return (
      <span className="event-board__clock">
        <span className="event-board__clock-label">{initialLive ? "Ends in" : "Starts in"}</span>
        <span className="event-board__clock-value">--</span>
      </span>
    );
  }

  const start = new Date(startsAt).getTime();
  const end = endsAt ? new Date(endsAt).getTime() : null;
  const live = Number.isFinite(start) && now >= start && (!end || now < end);

  if (live) {
    if (end && Number.isFinite(end)) {
      const value = parts(end, now);
      return (
        <span className="event-board__clock">
          <span className="event-board__clock-label">Ends in</span>
          <span className="event-board__clock-value">
            {value.days}d {pad(value.hours)}h {pad(value.minutes)}m {pad(value.seconds)}s
          </span>
        </span>
      );
    }
    return (
      <span className="event-board__clock">
        <span className="event-board__clock-label">Status</span>
        <span className="event-board__clock-value event-board__clock-value--live">Live now</span>
      </span>
    );
  }

  if (Number.isFinite(start) && now < start) {
    const value = parts(start, now);
    return (
      <span className="event-board__clock">
        <span className="event-board__clock-label">Starts in</span>
        <span className="event-board__clock-value">
          {value.days}d {pad(value.hours)}h {pad(value.minutes)}m {pad(value.seconds)}s
        </span>
      </span>
    );
  }

  return (
    <span className="event-board__clock">
      <span className="event-board__clock-label">Status</span>
      <span className="event-board__clock-value">Finished</span>
    </span>
  );
}
