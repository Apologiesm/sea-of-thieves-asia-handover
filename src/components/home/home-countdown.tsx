"use client";

import { useEffect, useState } from "react";
import { countdownParts } from "@/lib/official/schedule";

const CELLS = [
  { key: "days", label: "DAYS" },
  { key: "hours", label: "HOURS" },
  { key: "minutes", label: "MINS" },
  { key: "seconds", label: "SECS" },
] as const;

export function HomeCountdown({ targetIso, label }: { targetIso: string; label: string }) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const first = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, []);

  const parts = now === null ? null : countdownParts(targetIso, new Date(now));

  return (
    <div className="home-countdown" role="timer" aria-label={label}>
      {CELLS.map((cell) => (
        <div key={cell.key} className="home-countdown__cell">
          <span className="home-countdown__digits">{parts?.display[cell.key] ?? "--"}</span>
          <span className="home-countdown__unit">{cell.label}</span>
        </div>
      ))}
    </div>
  );
}
