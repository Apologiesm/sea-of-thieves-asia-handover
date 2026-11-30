import Link from "next/link";
import { EVENT_TYPES } from "@/lib/content/site-config";
import { eventStatusLabel, getEventStatus } from "@/lib/time/zone";
import { LocalTime } from "@/components/ui/local-time";
import { EventCover } from "@/components/event/EventCover";
import type { EventRecord } from "@/lib/event/types";

export function EventCard({ event }: { event: EventRecord }) {
  const typeLabel = EVENT_TYPES.find((type) => type.value === event.event_type)?.label ?? "Community event";
  const lifecycle = getEventStatus(event);

  return (
    <article className="paper-panel paper-panel--teal event-paper-card">
      <div className="event-paper-card__head">
        <p className="paper-eyebrow">{typeLabel}</p>
        <span className={`event-paper-card__status event-paper-card__status--${lifecycle}`}>
          {eventStatusLabel(lifecycle)}
        </span>
      </div>
      <h3>{event.title}</h3>
      <EventCover
        url={event.image_url}
        title={event.title}
        className="event-paper-card__image"
      />
      <p className="event-paper-card__time">
        <LocalTime iso={event.starts_at} endIso={event.ends_at} timeZone={event.timezone} showZone />
      </p>
      {event.description ? <p className="event-paper-card__body">{event.description}</p> : null}
      <div className="event-paper-card__meta">
        {event.region ? <span>Region: {event.region}</span> : null}
        {event.platform ? <span>Platform: {event.platform}</span> : null}
      </div>
      <Link href={`/events/${event.id}`} className="event-paper-card__link">
        {lifecycle === "live" ? "Join live event" : "View event"} <span aria-hidden="true">→</span>
      </Link>
    </article>
  );
}
