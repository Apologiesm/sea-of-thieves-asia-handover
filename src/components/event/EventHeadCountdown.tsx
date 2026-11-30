import { HomeCountdown } from "@/components/home/home-countdown";
import type { EventLifecycle } from "@/lib/time/zone";

type Props = {
  title: string;
  startsAt: string | null;
  endsAt: string | null;
  status: EventLifecycle;
};

/** The event-head countdown follows the live status: starts in, then ends in. */
export function EventHeadCountdown({ title, startsAt, endsAt, status }: Props) {
  const target = status === "live" ? endsAt : status === "scheduled" ? startsAt : null;
  const label =
    status === "live"
      ? "ENDS IN"
      : status === "scheduled"
        ? "STARTS IN"
        : status === "cancelled"
          ? "EVENT CANCELLED"
          : status === "completed" || status === "archived"
            ? "EVENT ENDED"
            : "EVENT DRAFT";

  if (!target) {
    const fallback =
      status === "live"
        ? "LIVE NOW · END TIME NOT PUBLISHED"
        : status === "scheduled"
          ? "START TIME PENDING"
          : label;
    return (
      <p className="text-xs uppercase tracking-[0.14em] text-content-muted">{fallback}</p>
    );
  }

  return (
    <div>
      <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-content-muted">
        {label}
      </span>
      <HomeCountdown
        targetIso={target}
        label={title + (status === "live" ? " ends in" : " starts in")}
      />
    </div>
  );
}
