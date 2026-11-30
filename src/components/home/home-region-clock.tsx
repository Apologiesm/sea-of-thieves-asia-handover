"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTimeZone } from "@/components/system/time-zone-provider";
import { TIME_ZONE_OPTIONS, getTimeZoneOffsetLabel } from "@/lib/time/zone";

type Snapshot = { time: string; date: string; offset: string; iso: string };

function twelveHour(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })
    .format(date)
    .toUpperCase();
}

function shortOffset(value: string): string {
  if (value === "UTC+00:00") return "UTC";
  return value.replace(":00", "").replace(/^UTC([+-])0/, "UTC$1");
}

export function HomeRegionClock() {
  const { timeZone, setTimeZone } = useTimeZone();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setSnapshot({
        time: twelveHour(now, timeZone),
        date: new Intl.DateTimeFormat("en-US", {
          timeZone,
          weekday: "short",
          day: "2-digit",
          month: "short",
        })
          .format(now)
          .toUpperCase(),
        offset: shortOffset(getTimeZoneOffsetLabel(timeZone, now)),
        iso: now.toISOString(),
      });
    };
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [timeZone]);

  return (
    <div className="home-clock">
      <div className="home-clock__top">
        <label className="sr-only" htmlFor="home-region-zone">
          Display time zone
        </label>
        <span className="home-clock__kicker" aria-hidden="true">REGION</span>
        <select
          id="home-region-zone"
          className="home-clock__place"
          value={timeZone}
          onChange={(event) => setTimeZone(event.target.value)}
          aria-label="Display time zone"
        >
          {TIME_ZONE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      <time className="home-clock__time" dateTime={snapshot?.iso} aria-live="off">
        {snapshot?.time ?? "--:-- --"}
      </time>
      <p className="home-clock__date">{snapshot?.date ?? "-- ---"}</p>
      <div className="home-clock__foot">
        <span className="home-clock__zone">{snapshot?.offset ?? "UTC"}</span>
        <Link href="/tools" className="home-card__link home-card__link--paper home-clock__link">
          TIME TOOLS <span aria-hidden="true">→</span>
        </Link>
      </div>
      <span className="sr-only">Time zone: {timeZone}</span>
    </div>
  );
}
