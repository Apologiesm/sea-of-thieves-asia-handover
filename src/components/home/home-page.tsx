import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { PaperDefs } from "@/components/paper/paper-defs";
import { EVENT_TYPES } from "@/lib/content/site-config";
import { getOfficialOverview } from "@/lib/official/event-queries";
import { HomeEventSlider } from "@/components/home/home-event-slider";
import { getLiveSnapshot } from "@/lib/live/queries";
import { listAnnouncements, listGallery } from "@/lib/m8/queries";
import { createClient } from "@/lib/supabase/server";
import { getViewerTimeZone } from "@/lib/time/viewer";
import { getEventStatus } from "@/lib/time/zone";
import { eventCoverKind } from "@/lib/event/media";
import {
  DATETIME_OPTIONS,
  DATE_OPTIONS,
  formatInTimeZone,
  timeZoneLabel,
} from "@/lib/time/zone";
import { HomeRegionClock } from "@/components/home/home-region-clock";
import { EventBoundaryRefresh } from "@/components/system/event-boundary-refresh";

type OfficialUpdate = {
  title: string;
  url: string;
  published_at: string | null;
  summary: string | null;
};

type FeaturedEvent = {
  key: string;
  eyebrow: string;
  title: string;
  description: string;
  image: string;
  alt: string;
  meta: string;
  endsLabel: string | null;
  startsAt: string | null;
  countdownTarget: string | null;
  countdownLabel: "STARTS IN" | "ENDS IN" | null;
  href: string;
  external: boolean;
  isLive: boolean;
  pinned?: boolean;
};

const FALLBACK_EVENT: FeaturedEvent = {
  key: "fallback",
  eyebrow: "UPCOMING EVENTS",
  title: "No event on the horizon",
  description: "Official and community events will appear here as soon as they are announced.",
  image: "/media/sot-horizon.jpg",
  alt: "A pirate ship sailing toward a tropical island at sunrise.",
  meta: "Check the events board for the latest schedule.",
  endsLabel: null,
  startsAt: null,
  countdownTarget: null,
  countdownLabel: null,
  href: "/events",
  external: false,
  isLive: false,
};

const FALLBACK_SHOTS = [
  {
    src: "/media/sot-horizon.jpg",
    alt: "A sloop at sunrise on calm water.",
  },
  {
    src: "/media/sot-tavern.jpg",
    alt: "A lantern-lit tavern at dusk.",
  },
  {
    src: "/media/sot-galleon.jpg",
    alt: "A galleon anchored off a palm-covered island.",
  },
];

function plainText(value: string | null | undefined, max = 180): string {
  if (!value) return "";
  const text = value
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#>*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? text.slice(0, max).trimEnd() + "…" : text;
}

async function getLatestOfficialUpdate(): Promise<OfficialUpdate | null> {
  const supabase = await createClient();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("official_updates")
    .select("title,url,published_at,summary")
    .or("hidden.is.null,hidden.eq.false")
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return (data as OfficialUpdate | null) ?? null;
}

function Artwork({
  src,
  alt,
  sizes,
  priority = false,
}: {
  src: string;
  alt: string;
  sizes: string;
  priority?: boolean;
}) {
  if (src.startsWith("/")) {
    return <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className="sot-art" />;
  }
  // Official artwork and member uploads use remote hosts outside the Next
  // image allow-list, so they are served directly.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading={priority ? "eager" : "lazy"} decoding="async" className="sot-art" />;
}

function ArrowLink({
  href,
  external = false,
  children,
}: {
  href: string;
  external?: boolean;
  children: ReactNode;
}) {
  if (external) {
    return (
      <a href={href} target="_blank" rel="noreferrer noopener" className="home-card__link home-card__link--paper">
        {children} <span aria-hidden="true">→</span>
      </a>
    );
  }
  return (
    <Link href={href} className="home-card__link home-card__link--paper">
      {children} <span aria-hidden="true">→</span>
    </Link>
  );
}

function Compass({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className} fill="none">
      <circle cx="16" cy="16" r="9.5" stroke="currentColor" strokeWidth="1" />
      <path d="M16 3.5v4M16 24.5v4M3.5 16h4M24.5 16h4" stroke="currentColor" strokeWidth="1" />
      <path d="m16 9 2.1 4.9L23 16l-4.9 2.1L16 23l-2.1-4.9L9 16l4.9-2.1L16 9Z" fill="currentColor" opacity=".8" />
    </svg>
  );
}

function LiveIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" className="mini-card__icon">
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.2" />
      <path d="M12 4v16M4 12h16M6.3 6.3l11.4 11.4M17.7 6.3 6.3 17.7" stroke="currentColor" strokeWidth=".8" opacity=".7" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
    </svg>
  );
}

type LiveKind = "fight" | "fleet" | "treasure" | "stream" | "challenge" | "standard";

function liveKindForCommunity(type: string | null): LiveKind {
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

function EventKindIcon({ kind }: { kind: LiveKind }) {
  if (kind === "fight") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" className="mini-card__live-icon">
        <path d="M4 4l12 12M20 4 8 16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M3 8l5-5M21 8l-5-5M8 21l5-5M16 21l-5-5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === "fleet") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" className="mini-card__live-icon">
        <path d="M3 15h18l-2.4 4H5.4L3 15Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M12 15V3l7 7-7 2.3" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === "treasure") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" className="mini-card__live-icon">
        <rect x="3.5" y="9.5" width="17" height="10" rx="1" stroke="currentColor" strokeWidth="1.3" />
        <path d="M3.5 9.5C3.5 6.5 7 5 12 5s8.5 1.5 8.5 4.5M3.5 14.5h17M12 9.5v5" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    );
  }
  if (kind === "stream") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" className="mini-card__live-icon">
        <rect x="3" y="5" width="18" height="13" rx="1" stroke="currentColor" strokeWidth="1.3" />
        <path d="m10 9 5 3-5 3V9Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === "challenge") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" className="mini-card__live-icon">
        <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.3" />
        <path d="m12 7 1.6 3.4L17 12l-3.4 1.6L12 17l-1.6-3.4L7 12l3.4-1.6L12 7Z" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" className="mini-card__live-icon">
      <path d="M6 21V4M6 5h11l-2 4 2 4H6" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  );
}

function UpdatesIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" className="mini-card__icon">
      <path d="M5 3.5h9l5 5v12H5v-17Z" stroke="currentColor" strokeWidth="1.2" />
      <path d="M14 3.5v5h5M8 12h8M8 15.5h8M8 8.5h3" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" className="mini-card__icon">
      <circle cx="12" cy="12" r="3.8" stroke="currentColor" strokeWidth="1.2" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  );
}

export async function HomePage() {
  const [officialOverview, snapshot, announcements, gallery, update, timeZone] = await Promise.all([
    getOfficialOverview(),
    getLiveSnapshot(),
    listAnnouncements(),
    listGallery("approved"),
    getLatestOfficialUpdate(),
    getViewerTimeZone(),
  ]);

  const official = officialOverview.view;
  const zone = timeZoneLabel(timeZone);

  function officialFeature(
    target: (typeof official.liveEvents)[number],
    isLive: boolean,
  ): FeaturedEvent {
    const end = target.endsAt && !target.endIsEstimated ? target.endsAt : null;
    return {
      key: 'official-' + target.eventExternalId + '-' + target.startsAt,
      eyebrow: isLive ? 'OFFICIAL GAME EVENT · LIVE NOW' : 'UPCOMING OFFICIAL EVENT',
      title: target.name,
      description:
        plainText(target.description, 230) ||
        'The next event published by the official Sea of Thieves Event Hub.',
      image: target.artworkUrl || '/media/sot-horizon.jpg',
      alt: target.name + ' artwork',
      meta: isLive
        ? 'Live now · Started ' + formatInTimeZone(target.startsAt, timeZone, DATETIME_OPTIONS) + ' · ' + zone
        : 'Starts ' + formatInTimeZone(target.startsAt, timeZone, DATETIME_OPTIONS) + ' · ' + zone,
      endsLabel: end ? 'Ends ' + formatInTimeZone(end, timeZone, DATETIME_OPTIONS) + ' · ' + zone : null,
      startsAt: target.startsAt,
      countdownTarget: isLive ? end : target.startsAt,
      countdownLabel: isLive ? (end ? 'ENDS IN' : null) : 'STARTS IN',
      href: target.sourceUrl || official.hubUrl,
      external: true,
      isLive,
    };
  }

  function communityFeature(
    target: NonNullable<typeof snapshot.pinned>,
    live: boolean,
  ): FeaturedEvent {
    return {
      key: 'community-' + target.id,
      eyebrow: target.is_featured
        ? live
          ? 'PINNED COMMUNITY EVENT · LIVE NOW'
          : 'PINNED COMMUNITY EVENT'
        : live
          ? 'LIVE COMMUNITY EVENT · JOIN NOW'
          : 'COMMUNITY EVENT',
      title: target.title,
      description:
        plainText(target.description, 230) ||
        'A community voyage. Times are shown in your selected region.',
      image:
        eventCoverKind(target.image_url) === 'image' && target.image_url
          ? target.image_url
          : '/media/sot-horizon.jpg',
      alt: target.title + ' event artwork',
      meta: live
        ? 'Live now · Started ' + formatInTimeZone(target.starts_at, timeZone, DATETIME_OPTIONS) + ' · ' + zone
        : 'Starts ' + formatInTimeZone(target.starts_at, timeZone, DATETIME_OPTIONS) + ' · ' + zone,
      endsLabel: target.ends_at
        ? 'Ends ' + formatInTimeZone(target.ends_at, timeZone, DATETIME_OPTIONS) + ' · ' + zone
        : null,
      startsAt: target.starts_at,
      countdownTarget: live ? target.ends_at : target.starts_at,
      countdownLabel: live ? (target.ends_at ? 'ENDS IN' : null) : 'STARTS IN',
      href: '/events/' + target.id,
      external: false,
      isLive: live,
    };
  }

  function partnerFeature(
    target: (typeof snapshot.partnerEvents)[number],
    live: boolean,
  ): FeaturedEvent {
    return {
      key: 'partner-' + target.external_id,
      eyebrow: live ? 'LIVE PARTNER EVENT · JOIN NOW' : 'UPCOMING PARTNER EVENT',
      title: target.title,
      description: plainText(target.description, 230) || 'A partner event is live now.',
      image: target.image_url || '/media/sot-horizon.jpg',
      alt: target.title + ' event artwork',
      meta: live
        ? 'Live now · Started ' + formatInTimeZone(target.starts_at, timeZone, DATETIME_OPTIONS) + ' · ' + zone
        : 'Starts ' + formatInTimeZone(target.starts_at, timeZone, DATETIME_OPTIONS) + ' · ' + zone,
      endsLabel: target.ends_at
        ? 'Ends ' + formatInTimeZone(target.ends_at, timeZone, DATETIME_OPTIONS) + ' · ' + zone
        : null,
      startsAt: target.starts_at,
      countdownTarget: live ? target.ends_at : target.starts_at,
      countdownLabel: live ? (target.ends_at ? 'ENDS IN' : null) : 'STARTS IN',
      href: target.event_url || '/events',
      external: Boolean(target.event_url),
      isLive: live,
    };
  }

  // The lead card is a voyage carousel. A pinned event always boards first;
  // the remaining community, partner, and official voyages follow it.
  const featureSlides: FeaturedEvent[] = [];
  const seenSlides = new Set<string>();
  function addSlide(slide: FeaturedEvent | null) {
    if (!slide || seenSlides.has(slide.key)) return;
    seenSlides.add(slide.key);
    featureSlides.push(slide);
  }

  if (snapshot.pinned?.starts_at) {
    addSlide({
      ...communityFeature(
        snapshot.pinned,
        getEventStatus(snapshot.pinned, snapshot.now) === 'live',
      ),
      pinned: true,
    });
  }
  for (const event of snapshot.activeEvents) {
    if (event.starts_at) addSlide(communityFeature(event, true));
  }
  for (const event of snapshot.scheduled.slice(0, 2)) {
    if (event.starts_at) addSlide(communityFeature(event, false));
  }
  for (const partner of snapshot.partnerEvents) {
    if (!partner.starts_at) continue;
    if (new Date(partner.starts_at).getTime() <= snapshot.now) {
      addSlide(partnerFeature(partner, true));
    }
  }
  for (const occurrence of official.liveEvents) {
    addSlide(officialFeature(occurrence, true));
  }
  if (official.next) addSlide(officialFeature(official.next, false));

  const slides = (featureSlides.length > 0 ? featureSlides : [FALLBACK_EVENT]).slice(0, 6);

  // This card is for community-run voyages only. Official events have their
  // own live status inside the in-game updates card.
  const liveItems = snapshot.activeEvents.map((event) => ({
    key: 'community-' + event.id,
    name: event.title,
    kind: liveKindForCommunity(event.event_type),
    kindLabel: EVENT_TYPES.find((type) => type.value === event.event_type)?.label ?? 'Community event',
    href: '/events/' + event.id,
    startsAt: event.starts_at,
    endsAt: event.ends_at,
  }));

  // When nothing is live, the card points at the nearest upcoming voyage
  // instead of implying that a scheduled event is already running.
  const nextUp = snapshot.next;

  const updateHref = update?.url ?? "/announcements";
  const updateExternal = Boolean(update?.url);
  const updateTitle = update?.title
    ? plainText(update.title, 95)
    : "Official news and the latest game updates.";

  const lead = announcements[0] ?? null;
  const newsHref = lead ? "/announcements/" + lead.id : "/announcements";
  const newsImage = lead?.cover_image_url || "/news/official-news.jpg";
  const newsTitle = lead?.title ?? "Latest dispatch";
  const newsTeaser =
    plainText(lead?.body, 150) || "Updates and stories from the Sea of Thieves community.";
  const newsDate = lead?.published_at
    ? formatInTimeZone(lead.published_at, timeZone, DATE_OPTIONS)
    : "FROM THE COMMUNITY";

  const approvedShots = gallery
    .filter((item) => item.media_kind === "image" && Boolean(item.previewUrl))
    .slice(0, 3)
    .map((item) => ({
      src: item.previewUrl as string,
      alt: item.alt_text || item.caption || "A community screenshot from Sea of Thieves.",
    }));
  const shots = [...approvedShots, ...FALLBACK_SHOTS].slice(0, 3);
  const boundaries = [
    ...officialOverview.occurrences.flatMap((occurrence) => [occurrence.startsAt, occurrence.endsAt]),
    ...snapshot.activeEvents.flatMap((event) => [event.starts_at, event.ends_at]),
    ...snapshot.scheduled.flatMap((event) => [event.starts_at, event.ends_at]),
    ...snapshot.partnerEvents.flatMap((event) => [event.starts_at, event.ends_at]),
  ];

  return (
    <div className="sot-home">
      <PaperDefs />
      <EventBoundaryRefresh timestamps={boundaries} />

      <section className="home-hero" aria-labelledby="hero-title">
        <div className="home-hero__media">
          <Image
            src="/media/sot-moonlit-shore.png"
            alt="A moonlit beach with palm trees and a pirate ship offshore."
            fill
            priority
            sizes="100vw"
            className="home-hero__image"
          />
        </div>
        <div className="home-hero__wash" aria-hidden="true" />
        <div className="sot-shell home-hero__inner">
          <div className="home-hero__copy">
            <h1 id="hero-title">Sea of Thieves Asia</h1>
            <p className="home-hero__subtitle">One sea. Many crews. One community.</p>
            <span className="home-hero__rule" aria-hidden="true" />
            <p className="home-hero__body">
              Discover events and sail with pirates across Asia.
            </p>
            <div className="home-hero__actions">
              <Link href="/events" className="home-hero__cta home-hero__cta--paper">
                Explore events
              </Link>
              <Link href="/about" className="home-hero__cta home-hero__cta--quiet">
                About SOTA
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section id="community" className="sot-community" aria-labelledby="community-title">
        <div className="sot-shell">
          <header className="community-head">
            <p className="sot-eyebrow">THE ASIA COMMUNITY</p>
            <h2 id="community-title">Across the Asian seas</h2>
            <div className="community-rule" aria-hidden="true">
              <span />
              <Compass className="community-rule__compass" />
              <span />
            </div>
          </header>

          <HomeEventSlider slides={slides} />

          <div className="sot-divider sot-divider--tight" aria-hidden="true">
            <span />
            <Compass className="sot-divider__compass" />
            <span />
          </div>

          <div className="sot-triptych">
            <article className="paper-panel paper-panel--teal mini-card mini-card--live">
              <div className="mini-card__head">
                <LiveIcon />
                <h3>Live right now</h3>
              </div>
              {liveItems.length > 0 ? (
                <>
                  {liveItems.map((item) => (
                    <div className="mini-card__live-event" key={item.key}>
                      <span className="mini-card__live-icon-wrap" aria-hidden="true">
                        <EventKindIcon kind={item.kind} />
                      </span>
                      <div className="mini-card__live-copy">
                        <p className="mini-card__live-name">{item.name}</p>
                        <p className="mini-card__live-meta">
                          <span className="mini-card__live-mark">LIVE · JOIN NOW</span>
                          <span>COMMUNITY · {item.kindLabel}</span>
                        </p>
                        {item.startsAt ? (
                          <p className="mini-card__live-when">
                            Started {formatInTimeZone(item.startsAt, timeZone, DATETIME_OPTIONS)} · {zone}
                          </p>
                        ) : null}
                        <p className="mini-card__live-when">
                          {item.endsAt
                            ? "Ends " + formatInTimeZone(item.endsAt, timeZone, DATETIME_OPTIONS) + " · " + zone
                            : "End time not published"}
                        </p>
                        <ArrowLink href={item.href}>JOIN LIVE EVENT</ArrowLink>
                      </div>
                    </div>
                  ))}
                </>
              ) : (
                <>
                  {nextUp ? (
                    <>
                      <p className="mini-card__body">
                        Quiet waters now. Next up: {nextUp.title}.
                      </p>
                      <div className="mini-card__meta">
                        <span className="mini-card__status">
                          <span className="mini-card__dot" aria-hidden="true" />
                          NEXT UP
                        </span>
                      </div>
                      <div className="mini-card__foot">
                        <ArrowLink href={`/events/${nextUp.id}`}>VIEW NEXT EVENT</ArrowLink>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="mini-card__body">Quiet waters across the Asian seas.</p>
                      <div className="mini-card__meta">
                        <span className="mini-card__status">
                          <span className="mini-card__dot" aria-hidden="true" />
                          QUIET WATERS
                        </span>
                      </div>
                      <div className="mini-card__foot">
                        <ArrowLink href="/events">VIEW EVENTS</ArrowLink>
                      </div>
                    </>
                  )}
                </>
              )}
            </article>

            <article className="paper-panel paper-panel--slate mini-card">
              <div className="mini-card__head">
                <UpdatesIcon />
                <h3>In-game updates</h3>
              </div>
              <p className="mini-card__body">{updateTitle}</p>
              {official.liveEvents.length > 0 ? (
                <div className="mini-card__official-live">
                  <span className="mini-card__official-live-label">
                    <span className="mini-card__official-live-dot" aria-hidden="true" />
                    OFFICIAL LIVE NOW
                  </span>
                  <p>{official.liveEvents.map((event) => event.name).join(" · ")}</p>
                </div>
              ) : null}
              <div className="mini-card__meta">
                <span className="mini-card__status">LATEST DISPATCH</span>
              </div>
              <div className="mini-card__foot">
                <ArrowLink href={updateHref} external={updateExternal}>
                  READ UPDATES
                </ArrowLink>
              </div>
            </article>

            <article className="paper-panel paper-panel--tan mini-card mini-card--clock">
              <div className="mini-card__head">
                <SunIcon />
                <h3>Regional time</h3>
              </div>
              <HomeRegionClock />
            </article>
          </div>

          <div className="sot-divider" aria-hidden="true">
            <span />
            <Compass className="sot-divider__compass" />
            <span />
          </div>

          <div className="sot-bottom">
            <article className="paper-panel paper-panel--news news-card">
              <h3 className="bottom-card__title">Community news</h3>
              <div className="bottom-card__rule" aria-hidden="true" />
              <div className="news-card__grid">
                <div className="news-card__art">
                  <Artwork src={newsImage} alt="Community news artwork." sizes="(min-width: 1024px) 20vw, 40vw" />
                </div>
                <div className="news-card__body">
                  <p className="paper-eyebrow">{newsDate}</p>
                  <h4>{newsTitle}</h4>
                  <p>{newsTeaser}</p>
                  <ArrowLink href={newsHref}>READ THE NEWS</ArrowLink>
                </div>
              </div>
            </article>

            <article className="paper-panel paper-panel--gallery gallery-card">
              <h3 className="bottom-card__title">Community gallery</h3>
              <div className="bottom-card__rule" aria-hidden="true" />
              <div className="gallery-card__shots">
                {shots.map((shot, index) => (
                  <div className="gallery-card__shot" key={shot.src + index}>
                    <Artwork
                      src={shot.src}
                      alt={shot.alt}
                      sizes="(min-width: 1024px) 12vw, 30vw"
                    />
                  </div>
                ))}
              </div>
              <div className="gallery-card__foot">
                <ArrowLink href="/gallery">MOMENTS FROM OUR VOYAGES</ArrowLink>
              </div>
            </article>
          </div>
        </div>
      </section>
    </div>
  );
}
