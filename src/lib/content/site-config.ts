/**
 * Single source of truth for all public-facing copy.
 * Source rules: docs/brand.md, docs/content.md, docs/assets.md.
 * Placeholder values are never rendered as real links.
 */

export const PLACEHOLDER = "REPLACE_BEFORE_LAUNCH" as const;
export const EMPTY_FOR_BETA = "EMPTY_FOR_BETA" as const;

export const SITE = {
  name: "Sea of Thieves Asia",
  shortName: "SoT Asia",
  description:
    "A fan community for Sea of Thieves players across the Asia region.",
  comingSoon: "Coming soon",
} as const;

export type SocialLink = {
  key: string;
  label: string;
  value: string;
};

export const SOCIAL_LINKS: readonly SocialLink[] = [
  { key: "discord", label: "Discord", value: "https://discord.com/invite/dSX5FNy6sB" },
  { key: "youtube", label: "YouTube", value: PLACEHOLDER },
  { key: "twitch", label: "Twitch", value: PLACEHOLDER },
  { key: "x", label: "X", value: PLACEHOLDER },
  { key: "instagram", label: "Instagram", value: "https://instagram.com/seaofthievesasia" },
  { key: "facebook", label: "Facebook", value: "https://facebook.com/SeaOfThievesAsia" },
  { key: "tiktok", label: "TikTok", value: PLACEHOLDER },
  { key: "contact", label: "Contact email", value: PLACEHOLDER },
] as const;

export type SectionKey =
  | "events"
  | "announcements"
  | "gallery";

export type SectionConfig = {
  key: SectionKey;
  title: string;
  href: string;
  description: string;
  state: typeof EMPTY_FOR_BETA;
};

export const SECTIONS: readonly SectionConfig[] = [
  {
    key: "events",
    title: "Events",
    href: "/events",
    description: "Community voyages, meetups, and activities.",
    state: EMPTY_FOR_BETA,
  },
  {
    key: "announcements",
    title: "Announcements",
    href: "/announcements",
    description: "News and updates from the community team.",
    state: EMPTY_FOR_BETA,
  },
  {
    key: "gallery",
    title: "Gallery",
    href: "/gallery",
    description: "Screenshots and artwork from the community.",
    state: EMPTY_FOR_BETA,
  },
] as const;

export function getSection(key: SectionKey): SectionConfig {
  return SECTIONS.find((section) => section.key === key) ?? SECTIONS[0];
}

export function getPreview(key: SectionKey): PreviewConfig {
  return PREVIEWS.find((preview) => preview.key === key) ?? PREVIEWS[0];
}

export const NAV_LINKS: readonly { href: string; label: string }[] = [
  { href: "/", label: "Home" },
  { href: "/events", label: "Events" },
  { href: "/announcements", label: "News" },
  { href: "/community", label: "Community" },
] as const;

export const HERO = {
  eyebrow: "Sea of Thieves Asia · A fan community for the Asia region",
  title: "Set Sail With Sea of Thieves Asia",
  subtitle: "Different waters. Different time zones. One shared horizon.",
  body: "Catch the official live window, plan the next voyage, or share the screenshots worth keeping. Events carry their own regional time, so a fleet night in Jakarta reads correctly in Manila and Seoul.",
  primaryCta: { label: "Browse events", href: "/events" },
  secondaryCta: { label: "Voyage tools", href: "/tools" },
  status: "Built by players, for players · Asia region",
} as const;

export const ABOUT = {
  eyebrow: "About the community",
  title: "A home for pirates across Asia",
  paragraphs: [
    "From Singapore and Jakarta to Manila, Seoul, Tokyo and beyond, Sea of Thieves Asia gathers players who sail the same seas in very different time zones. The fleets here meet on weekday evenings after work, on weekend mornings before the heat sets in, and late at night across the region.",
    "Everything on this site is shaped by the people who actually sail: hosts publishing voyages with times shown in your own zone, the official live window tracked in one place, and screenshots shared by real members. Nothing is published until it is real.",
  ],
  pillars: [
    {
      title: "One region, many hours",
      body: "Events carry their own timezone and show your local time, so a fleet night in Jakarta still reads clearly in Manila or Seoul.",
    },
    {
      title: "One shared schedule",
      body: "Official live windows and community voyages share one board, with countdowns that tick in your own region's time.",
    },
    {
      title: "Built from real voyages",
      body: "Screenshots and event reports come from members' own sessions, shared with their permission.",
    },
  ],
} as const;

export const CINEMATIC = {
  horizon: {
    key: "horizon",
    eyebrow: "Horizon",
    title: "First light over the archipelago",
    body: "Morning sails across the region, from the South China Sea to the straits around Singapore and the islands north of the Philippines.",
    detail: "Fleets here are usually posted for the evening, once the region's work day ends.",
    image: "/media/sot-horizon.jpg",
    video: "/media/sot-horizon-motion.mp4",
    alt: "A pirate looking out over calm water at sunrise from the deck of a sloop.",
  },
  fleet: {
    key: "fleet",
    eyebrow: "Fleet",
    title: "Sails on the same water",
    body: "Fleet nights put three, four or six crews on one stretch of ocean and let the evening run itself: galleon lines off an outpost, a brigantine contest, a sloop doing the quiet work.",
    detail: "Every voyage shows its regional start time up front, so you can join the one that sails when you do.",
    image: "/media/sot-galleon.jpg",
    video: "/media/sot-galleon-motion.mp4",
    alt: "A galleon anchored off a palm-covered island at golden hour.",
  },
  tavern: {
    key: "tavern",
    eyebrow: "Tavern",
    title: "The lantern stays lit",
    body: "Between voyages the conversation lives on Discord: voyage planning, trade runs, tall tale help, and the screenshots worth keeping. New captains are always welcome to pull up a chair.",
    detail: "Event reports and gallery submissions are reviewed by moderators before they go public.",
    image: "/media/sot-tavern.jpg",
    video: "/media/sot-tavern-motion.mp4",
    alt: "The lit window of a tavern on the water at dusk.",
  },
} as const;

/**
 * Event formats. The first six are the community formats the site advertises
 * and the ones shown in "Event formats we run". The two legacy types
 * (pvp_tournament, new_captain_orientation) are kept so older records still
 * render correctly.
 */
export const EVENT_TYPES = [
  { value: "fight_nights", label: "Fight Nights" },
  { value: "last_ship_standing", label: "Last Ship Standing" },
  { value: "fleet_night", label: "Fleet Night" },
  { value: "treasure_hunt", label: "Treasure Hunt" },
  { value: "stream_night", label: "Stream Night" },
  { value: "community_challenge", label: "Community Challenge" },
  { value: "pvp_tournament", label: "PvP Tournament (legacy)" },
  { value: "new_captain_orientation", label: "New Captain Orientation (legacy)" },
] as const;

export const EVENT_STATUSES = ["draft", "published", "cancelled", "completed"] as const;
export const EVENT_REGIONS = [
  "Asia",
  "Central America",
  "Europe",
  "Middle East",
  "North America",
  "Pacific",
  "South America",
] as const;
export type EventRegion = (typeof EVENT_REGIONS)[number];
export function isEventRegion(value: string): value is EventRegion {
  return (EVENT_REGIONS as readonly string[]).includes(value);
}
export const EVENT_PLATFORMS = ["PC", "Xbox", "PlayStation", "Cross-platform"] as const;
export const ASIAN_TIMEZONES = [
  "Asia/Singapore",
  "Asia/Kuala_Lumpur",
  "Asia/Bangkok",
  "Asia/Jakarta",
  "Asia/Manila",
  "Asia/Ho_Chi_Minh",
  "Asia/Shanghai",
  "Asia/Hong_Kong",
  "Asia/Taipei",
  "Asia/Seoul",
  "Asia/Tokyo",
  "Asia/Kolkata",
  "Asia/Dubai",
] as const;

export const EVENT_PRIVACY_NOTICE =
  "Events show the details the host publishes. RSVPs are visible only to the event host and moderators; other members see aggregate counts, not who attended.";

export type FeatureConfig = {
  key: string;
  title: string;
  description: string;
  size: "large" | "small";
};

export const FEATURES: readonly FeatureConfig[] = [
  {
    key: "events",
    title: "Sail together",
    description: "Fleet nights, Fight Nights and community voyages — with times shown in your region.",
    size: "small",
  },
  {
    key: "gallery",
    title: "Share the view",
    description: "A moderated place for the screenshots, clips and strange sea stories worth keeping.",
    size: "large",
  },
] as const;

export type PreviewConfig = {
  key: SectionKey;
  eyebrow: string;
  title: string;
  description: string;
  emptyTitle: string;
  emptyDescription: string;
  reverse: boolean;
};

export const PREVIEWS: readonly PreviewConfig[] = [
  {
    key: "events",
    eyebrow: "Events",
    title: "The next voyage starts here",
    description:
      "Community voyages, meetups, and seasonal activities will be announced here. Nothing is published until it is real.",
    emptyTitle: "No voyages on the horizon",
    emptyDescription: "Nothing is on the calendar right now. Organizers publish voyages here, and each one shows its own regional time.",
    reverse: false,
  },
  {
    key: "gallery",
    eyebrow: "Gallery",
    title: "Stories worth keeping",
    description:
      "A moderated collection of screenshots and artwork from the community. Every image gets here through review.",
    emptyTitle: "The gallery is waiting",
    emptyDescription: "Upload a screenshot from your last voyage. Everything is reviewed before it appears here.",
    reverse: false,
  },
  {
    key: "announcements",
    eyebrow: "News",
    title: "Signals from the shore",
    description:
      "Updates from the community team, posted here once there is something genuine to report.",
    emptyTitle: "All quiet for now",
    emptyDescription: "Community announcements appear here when the team has something worth posting.",
    reverse: false,
  },
] as const;

export const JOIN_CTA = {
  eyebrow: "The community is on Discord",
  title: "Join us on Discord",
  body: "Conversations, voice channels, and voyage planning live on our Discord server. Join us there to stay up to date.",
  buttonLabel: "Join Discord",
  linkValue: "https://discord.com/invite/dSX5FNy6sB",
  note: "You will be taken to Discord to accept the invite.",
} as const;

export type FooterItem = { label: string; value: string };

export const FOOTER = {
  tagline: "A fan community for Sea of Thieves players in Asia.",
  columns: [
    {
      title: "Explore",
      items: [
        ...NAV_LINKS.map((l) => ({ label: l.label, value: l.href })),
        { label: "Voyage tools", value: "/tools" },
      ],
    },
    {
      title: "Community",
      // Only configured destinations are listed. An unset social link is
      // omitted rather than rendered as a dead "coming soon" row.
      items: SOCIAL_LINKS.filter(
        (l) => l.key !== "contact" && l.value !== PLACEHOLDER,
      ).map((l) => ({
        label: l.label,
        value: l.value,
      })),
    },
    {
      title: "Information",
      items: [
        { label: "About SOTA", value: "/about" },
        { label: "Rules", value: "/conduct" },
        { label: "Privacy", value: "/privacy" },
        { label: "Terms", value: "/terms" },
        { label: "Security", value: "/security" },
        { label: "Data request", value: "/data-request" },
      ] as FooterItem[],
    },
  ],
} as const;

export const ANNOUNCEMENT_CATEGORIES = [
  "Events", "Updates", "Community News", "Server Rules", "Opportunities",
] as const;

export const GALLERY_ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm"] as const;
export const GALLERY_MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const GALLERY_MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export const REPORT_TARGETS = [
  { value: "profile", label: "Pirate profile" },
  { value: "event", label: "Event" },
  { value: "comment", label: "Comment" },
  { value: "gallery_item", label: "Gallery item" },
  { value: "announcement", label: "Announcement" },
] as const;

export const ROLE_LABELS = {
  member: "Pirate",
  moderator: "Partner",
  admin: "Staff",
  owner: "Guardian",
} as const;

export const ADMIN_PRIVACY_NOTICE =
  "Moderation actions are private. Only authorized Staff members, Partners, and Guardians can view reports or change content status. Every sensitive action is written to an audit log.";

export const SECURITY_CONTACT_EMAIL = "";

export const LIVE_SEAS = {
  eyebrow: "Live seas",
  title: "What's sailing right now",
  description: "Real event status and regional timings. Nothing is shown as live until a host publishes it.",
  liveLabel: "Live now",
  nextLabel: "Next on the horizon",
  noLive: "No event is live right now",
  noLiveDetail: "Organizers publish events through the events system. When one starts, it appears here automatically.",
  noNext: "No voyage scheduled yet",
  updatesTitle: "In-game updates",
  updatesDetail: "Community-curated notes only. Official news is never reproduced without permission.",
  noUpdates: "No in-game updates published yet",
  formatsTitle: "Event formats we run",
  formatsDetail: "Each host sets the start time when they publish a voyage, and it is shown in your own region's clock.",
} as const;

export const EVENT_FORMATS = [
  { key: "fight_nights", label: "Fight Nights", note: "Open PvP evenings", timing: "Set by host" },
  { key: "last_ship_standing", label: "Last Ship Standing", note: "Fleet elimination", timing: "Set by host" },
  { key: "fleet_night", label: "Fleet Night", note: "Casual group sailing", timing: "Set by host" },
  { key: "treasure_hunt", label: "Treasure Hunt", note: "Region-wide goal", timing: "Set by host" },
  { key: "stream_night", label: "Stream Night", note: "Community creators", timing: "Set by host" },
  { key: "community_challenge", label: "Community Challenge", note: "Seasonal objective", timing: "Set by host" },
] as const;

export const QUICK_ACTIONS = [
  { label: "Discord invite", href: "https://discord.com/invite/dSX5FNy6sB", external: true },
  { label: "Events calendar", href: "/events", external: false },
  { label: "Report an issue", href: "/report", external: false },
  { label: "Voyage checklist", href: "/tools", external: false },
] as const;

export const DISCORD_EVENTS = {
  eyebrow: "LIVE & UPCOMING",
  title: "Live event board",
  description:
    "The official and community windows that are live, what starts next, and Discord transmissions when they arrive.",
  empty: "Nothing is live or scheduled right now. The board fills from the official schedule and community feeds.",
  credit:
    "Official windows come from the Sea of Thieves Event Hub. Community and Discord entries stay exactly as published.",
} as const;

