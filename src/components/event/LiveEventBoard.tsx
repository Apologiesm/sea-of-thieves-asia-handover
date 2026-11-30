import Link from "next/link";
import { DISCORD_EVENTS, EVENT_TYPES } from "@/lib/content/site-config";
import { formatInTimeZone, timeZoneLabel } from "@/lib/time/zone";
import { getViewerTimeZone } from "@/lib/time/viewer";
import type { EventRecord } from "@/lib/event/types";
import type { LiveSnapshot } from "@/lib/live/queries";
import type { NextOfficialEventView } from "@/lib/official/event-queries";
import { EventBoardCountdown } from "./EventBoardCountdown";

type Source = "OFFICIAL" | "COMMUNITY" | "DISCORD";
type BoardState = "live" | "upcoming";
type Kind = "fight" | "fleet" | "treasure" | "stream" | "challenge" | "standard";

type BoardRow = {
  key: string;
  title: string;
  source: Source;
  kind: Kind;
  kindLabel: string;
  whenText: string;
  startsAt: string;
  endsAt: string | null;
  state: BoardState;
  href: string;
  external: boolean;
  actionLabel: string;
};

type Props = {
  official: NextOfficialEventView;
  community: LiveSnapshot;
  limit?: number;
};

const BOARD_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
};

function text(...parts: Array<string | number>) {
  return parts.join("");
}

function kindForOfficial(name: string, category: string | null): Kind {
  const haystack = (name + " " + (category ?? "")).toLowerCase();
  if (/fight|battle|arena|pvp|last ship/.test(haystack)) return "fight";
  if (/fleet|ship|sail/.test(haystack)) return "fleet";
  if (/gold|treasure|loot|chest|horde/.test(haystack)) return "treasure";
  if (/stream|twitch|drop/.test(haystack)) return "stream";
  if (/emissar|fortune|challenge|community/.test(haystack)) return "challenge";
  return "standard";
}

function kindForCommunity(type: string | null): Kind {
  switch (type) {
    case "fight_nights":
    case "last_ship_standing":
    case "pvp_tournament":
      return "fight";
    case "fleet_night":
      return "fleet";
    case "treasure_hunt":
      return "treasure";
    case "stream_night":
      return "stream";
    case "community_challenge":
      return "challenge";
    default:
      return "standard";
  }
}

function kindName(kind: Kind): string {
  if (kind === "fight") return "Fight Night";
  if (kind === "fleet") return "Fleet Night";
  if (kind === "treasure") return "Treasure";
  if (kind === "stream") return "Stream";
  if (kind === "challenge") return "Challenge";
  return "Event";
}

function BoardKindIcon({ kind }: { kind: Kind }) {
  if (kind === "fight") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" className="event-board__kind-icon">
        <path d="M4 4l12 12M20 4 8 16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M3 8l5-5M21 8l-5-5M8 21l5-5M16 21l-5-5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === "fleet") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" className="event-board__kind-icon">
        <path d="M3 15h18l-2.4 4H5.4L3 15Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M12 15V3l7 7-7 2.3" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === "treasure") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" className="event-board__kind-icon">
        <rect x="3.5" y="9.5" width="17" height="10" rx="1" stroke="currentColor" strokeWidth="1.3" />
        <path d="M3.5 9.5C3.5 6.5 7 5 12 5s8.5 1.5 8.5 4.5M3.5 14.5h17M12 9.5v5" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    );
  }
  if (kind === "stream") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" className="event-board__kind-icon">
        <rect x="3" y="5" width="18" height="13" rx="1" stroke="currentColor" strokeWidth="1.3" />
        <path d="m10 9 5 3-5 3V9Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === "challenge") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" className="event-board__kind-icon">
        <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.3" />
        <path d="m12 7 1.6 3.4L17 12l-3.4 1.6L12 17l-1.6-3.4L7 12l3.4-1.6L12 7Z" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" className="event-board__kind-icon">
      <path d="M6 21V4M6 5h11l-2 4 2 4H6" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  );
}

function communityKind(event: EventRecord): { kind: Kind; label: string } {
  const kind = kindForCommunity(event.event_type);
  const label = EVENT_TYPES.find((type) => type.value === event.event_type)?.label ?? "Community event";
  return { kind, label };
}

function BoardLink({ row }: { row: BoardRow }) {
  const label = row.external ? "Open " + row.title + " in a new tab" : "View " + row.title;
  if (row.external) {
    return (
      <a
        className="event-board__link"
        href={row.href}
        target="_blank"
        rel="noreferrer noopener"
        aria-label={label}
      >
        {row.actionLabel} <span aria-hidden="true">↗</span>
      </a>
    );
  }
  return (
    <Link className="event-board__link" href={row.href} aria-label={label}>
      {row.actionLabel} <span aria-hidden="true">→</span>
    </Link>
  );
}

/**
 * One compact board for everything happening now and next.
 *
 * Discord rows are optional; official live/next rows always keep the board
 * useful even before a community bot has posted anything.
 */
export async function LiveEventBoard({ official, community, limit = 5 }: Props) {
  const timeZone = await getViewerTimeZone();
  const zone = timeZoneLabel(timeZone);
  const now = community.now;
  const rows: BoardRow[] = [];

  function add(row: BoardRow) {
    if (!rows.some((item) => item.key === row.key)) rows.push(row);
  }

  function whenText(startsAt: string, endsAt: string | null, live: boolean) {
    const start = formatInTimeZone(startsAt, timeZone, BOARD_DATE_OPTIONS);
    const end = endsAt ? formatInTimeZone(endsAt, timeZone, BOARD_DATE_OPTIONS) : null;
    return text(
      live ? "Started " : "Starts ",
      start,
      " · ",
      end ? "Ends " + end : "End time not published",
      " · ",
      zone,
    );
  }

  // Every official event that is live goes on the board, not just the one
  // chosen for the hero card. Two official events can run at the same time.
  for (const event of official.liveEvents) {
    const kind = kindForOfficial(event.name, event.category);
    add({
      key: text("official-live-", event.eventExternalId, "-", event.startsAt),
      title: event.name,
      source: "OFFICIAL",
      kind,
      kindLabel: event.category || kindName(kind),
      whenText: whenText(event.startsAt, event.endsAt, true),
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      state: "live",
      href: event.sourceUrl ?? official.hubUrl,
      external: true,
      actionLabel: "Open",
    });
  }

  // One next window per official event, so none disappear just because a
  // community event is also scheduled.
  for (const event of official.upcomingEvents) {
    const kind = kindForOfficial(event.name, event.category);
    add({
      key: text("official-next-", event.eventExternalId, "-", event.startsAt),
      title: event.name,
      source: "OFFICIAL",
      kind,
      kindLabel: event.category || kindName(kind),
      whenText: whenText(event.startsAt, event.endsAt, false),
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      state: "upcoming",
      href: event.sourceUrl ?? official.hubUrl,
      external: true,
      actionLabel: "Open",
    });
  }

  for (const event of community.activeEvents) {
    const startsAt = event.starts_at;
    if (!startsAt) continue;
    const meta = communityKind(event);
    add({
      key: text("community-live-", event.id, "-", startsAt),
      title: event.title,
      source: "COMMUNITY",
      kind: meta.kind,
      kindLabel: meta.label,
      whenText: whenText(startsAt, event.ends_at, true),
      startsAt,
      endsAt: event.ends_at,
      state: "live",
      href: "/events/" + event.id,
      external: false,
      actionLabel: "Join now",
    });
  }

  const communityUpcoming = [community.next, community.spotlight]
    .filter((event): event is EventRecord => Boolean(event?.starts_at))
    .filter((event) => new Date(event.starts_at as string).getTime() > now);
  for (const event of communityUpcoming) {
    const startsAt = event.starts_at;
    if (!startsAt) continue;
    const meta = communityKind(event);
    add({
      key: text("community-next-", event.id, "-", startsAt),
      title: event.title,
      source: "COMMUNITY",
      kind: meta.kind,
      kindLabel: meta.label,
      whenText: whenText(startsAt, event.ends_at, false),
      startsAt,
      endsAt: event.ends_at,
      state: "upcoming",
      href: "/events/" + event.id,
      external: false,
      actionLabel: event.is_featured ? "View pinned event" : "Details",
    });
  }

  for (const event of community.partnerEvents) {
    if (!event.starts_at) continue;
    const start = new Date(event.starts_at).getTime();
    const end = event.ends_at ? new Date(event.ends_at).getTime() : null;
    if (!Number.isFinite(start)) continue;
    const live = start <= now && (!end || now <= end);
    if (start <= now && !live) continue;
    add({
      key: text("discord-", event.external_id, "-", event.starts_at),
      title: event.title,
      source: "DISCORD",
      kind: kindForOfficial(event.title, null),
      kindLabel: "Community event",
      whenText: whenText(event.starts_at, event.ends_at, live),
      startsAt: event.starts_at,
      endsAt: event.ends_at,
      state: live ? "live" : "upcoming",
      href: event.event_url ?? "https://discord.com/invite/dSX5FNy6sB",
      external: true,
      actionLabel: live ? "Join now" : "Open",
    });
  }

  rows.sort((a, b) => {
    if (a.state !== b.state) return a.state === "live" ? -1 : 1;
    return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
  });

  const liveRows = rows.filter((row) => row.state === "live");
  const upcomingRows = rows.filter((row) => row.state === "upcoming").slice(0, limit);
  const visible = [...liveRows, ...upcomingRows];
  const liveCount = liveRows.length;

  return (
    <div className="paper-panel paper-panel--slate event-board">
      <div className="event-board__head">
        <div>
          <p className="paper-eyebrow">{DISCORD_EVENTS.eyebrow}</p>
          <h2 id="live-event-board-title">{DISCORD_EVENTS.title}</h2>
          <p className="event-board__intro">{DISCORD_EVENTS.description}</p>
        </div>
        <span className={liveCount > 0 ? "event-board__count event-board__count--live" : "event-board__count"}>
          <span className="event-board__count-dot" aria-hidden="true" />
          {liveCount > 0 ? liveCount + " live now" : "No live events"}
        </span>
      </div>

      {visible.length === 0 ? (
        <p className="event-board__empty">{DISCORD_EVENTS.empty}</p>
      ) : (
        <div className="event-board__rows">
          {visible.map((row) => (
            <article className={row.state === "live" ? "event-board__row event-board__row--live" : "event-board__row"} key={row.key}>
              <div className="event-board__state">
                <span className={row.state === "live" ? "event-board__badge event-board__badge--live" : "event-board__badge"}>
                  {row.state === "live" ? row.source === "OFFICIAL" ? "LIVE" : "LIVE · JOIN NOW" : "UPCOMING"}
                </span>
                <span className={"event-board__source event-board__source--" + row.source.toLowerCase()}>
                  {row.source}
                </span>
              </div>

              <div className="event-board__identity">
                <span className="event-board__kind" aria-hidden="true">
                  <BoardKindIcon kind={row.kind} />
                </span>
                <div className="event-board__copy">
                  <h3>{row.title}</h3>
                  <p>
                    {row.kindLabel} <span aria-hidden="true">·</span> {row.whenText}
                  </p>
                </div>
              </div>

              <EventBoardCountdown startsAt={row.startsAt} endsAt={row.endsAt} initialLive={row.state === "live"} />

              <BoardLink row={row} />
            </article>
          ))}
        </div>
      )}

      <p className="event-board__credit">{DISCORD_EVENTS.credit}</p>
    </div>
  );
}
