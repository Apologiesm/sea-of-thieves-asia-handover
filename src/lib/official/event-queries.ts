import "server-only";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  buildOccurrences,
  selectNextOfficial,
  selectOfficialWindows,
  type Occurrence,
  type OfficialEventRecord,
  type RecurrenceRule,
  type ScheduleException,
} from "@/lib/official/schedule";
import { requestOfficialRefreshIfStale } from "@/lib/official/official-refresh";

export const EVENT_HUB_URL = "https://www.seaofthieves.com/event-hub";

/** Keep a long-running event in view even if it began weeks ago. */
const LOOKBACK_MS = 90 * 86_400_000;
/** Recurring rules are expanded far enough ahead to cover every announced cycle. */
const HORIZON_MS = 120 * 86_400_000;

export type NextOfficialEventView = {
  state: "live" | "upcoming" | "none";
  /** The headline event for the main card. */
  live: Occurrence | null;
  next: Occurrence | null;
  /** Every official occurrence that is live at this instant, headline first. */
  liveEvents: Occurrence[];
  /** The next future window for each official event that is not live. */
  upcomingEvents: Occurrence[];
  /** Wording the hub attached to the selected event, e.g. "Coming Soon". */
  flag: string | null;
  storedEvents: number;
  lastSuccessAt: string | null;
  lastAttemptAt: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  /** A background source check was queued for this request. */
  checkingNow: boolean;
  /** Pre-computed, so the server and client render the same words. */
  checkedLabel: string | null;
  hubUrl: string;
};

export type OfficialOverview = {
  view: NextOfficialEventView;
  /** Every live and upcoming occurrence, used by the full schedule. */
  occurrences: Occurrence[];
};

type EventRow = {
  external_id: string;
  name: string;
  category: string | null;
  flag: string | null;
  description: string | null;
  source_url: string | null;
  artwork_url: string | null;
  starts_at: string | null;
  ends_at: string | null;
  schedule_note: string | null;
  recurrence: RecurrenceRule | null;
  tier: string;
  status: string;
  featured_ship: string | null;
  checked_at: string | null;
};

type SyncRow = {
  last_attempt_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
};

function toRecord(row: EventRow): OfficialEventRecord {
  return {
    externalId: row.external_id,
    name: row.name,
    category: row.category,
    description: row.description,
    sourceUrl: row.source_url,
    artworkUrl: row.artwork_url,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    scheduleNote: row.schedule_note,
    recurrence: row.recurrence,
    tier: row.tier === "ambient" ? "ambient" : "headline",
    status:
      row.status === "verified" ? "verified" : row.status === "cancelled" ? "cancelled" : "unverified",
    featuredShip: row.featured_ship,
  };
}

function freshnessLabel(iso: string | null, now: Date): string | null {
  if (!iso) return null;
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "Checked just now";
  if (minutes < 60) return `Checked ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Checked ${hours} h ago`;
  return `Checked ${Math.round(hours / 24)} d ago`;
}

function emptyOverview(
  now: Date,
  sync: SyncRow | null,
  checkingNow: boolean,
): OfficialOverview {
  const lastSuccessAt = sync?.last_success_at ?? null;
  return {
    view: {
      state: "none",
      live: null,
      next: null,
      liveEvents: [],
      upcomingEvents: [],
      flag: null,
      storedEvents: 0,
      lastSuccessAt,
      lastAttemptAt: sync?.last_attempt_at ?? null,
      lastCheckedAt: lastSuccessAt,
      lastError: sync?.last_error ?? null,
      checkingNow,
      checkedLabel: freshnessLabel(lastSuccessAt, now),
      hubUrl: EVENT_HUB_URL,
    },
    occurrences: [],
  };
}

/**
 * Read the stored official schedule once and derive every view from it.
 *
 * The source itself is checked in the background when it is stale. Page data
 * never waits for seaofthieves.com, and a failed fetch cannot blank the last
 * verified schedule.
 */
export async function getOfficialOverview(now: Date = new Date()): Promise<OfficialOverview> {
  const supabase = await createClient();
  if (!supabase) return emptyOverview(now, null, false);

  // sync_state is admin-only by RLS. The status fields are safe to show to
  // visitors, so read them with the server-only client instead of widening the
  // table's public policy or exposing last_error wholesale.
  const statusClient = createAdminClient() ?? supabase;
  const [eventsResult, exceptionsResult, syncResult] = await Promise.all([
    supabase
      .from("official_events")
      .select(
        "external_id, name, category, flag, description, source_url, artwork_url, starts_at, ends_at, schedule_note, recurrence, tier, status, featured_ship, checked_at",
      ),
    supabase
      .from("official_event_exceptions")
      .select("event_external_id, occurs_on, kind, reason"),
    statusClient
      .from("sync_state")
      .select("last_attempt_at, last_success_at, last_error")
      .eq("source", "official_events")
      .maybeSingle(),
  ]);

  const sync = (syncResult.data ?? null) as SyncRow | null;
  if (eventsResult.error) return emptyOverview(now, sync, false);

  const rows = (eventsResult.data ?? []) as EventRow[];
  const checkingNow = requestOfficialRefreshIfStale(sync?.last_attempt_at ?? null, now);
  if (rows.length === 0) return emptyOverview(now, sync, checkingNow);

  const events = rows.map(toRecord);
  const exceptions = (exceptionsResult.data ?? []).map((row) => ({
    eventExternalId: row.event_external_id as string,
    occursOn: row.occurs_on as string,
    kind: (row.kind as "skip" | "cancelled") ?? "skip",
    reason: (row.reason as string | null) ?? null,
  })) satisfies ScheduleException[];

  const occurrences = buildOccurrences(events, {
    now,
    from: new Date(now.getTime() - LOOKBACK_MS),
    until: new Date(now.getTime() + HORIZON_MS),
    exceptions,
  });
  const selection = selectNextOfficial(occurrences, now);
  const { liveEvents, upcomingEvents } = selectOfficialWindows(occurrences, now);
  const selected = selection.live ?? selection.next ?? liveEvents[0] ?? upcomingEvents[0] ?? null;

  // Rows are only written after a successful read, so the newest checked_at is
  // the last verified sync. Publicly readable, unlike the admin sync_state row.
  const lastChecked = rows
    .map((row) => row.checked_at)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1) ?? null;
  const selectedRow = selected
    ? rows.find((row) => row.external_id === selected.eventExternalId)
    : undefined;

  const state = liveEvents.length > 0 ? "live" : upcomingEvents.length > 0 ? "upcoming" : "none";
  const lastCheckedAt = lastChecked ?? sync?.last_success_at ?? null;

  return {
    view: {
      state,
      live: selection.live ?? liveEvents[0] ?? null,
      next: selection.next ?? upcomingEvents[0] ?? null,
      liveEvents,
      upcomingEvents,
      flag: selectedRow?.flag ?? null,
      storedEvents: rows.length,
      lastSuccessAt: sync?.last_success_at ?? null,
      lastAttemptAt: sync?.last_attempt_at ?? null,
      lastCheckedAt,
      lastError: sync?.last_error ?? null,
      checkingNow,
      checkedLabel: freshnessLabel(lastCheckedAt, now),
      hubUrl: EVENT_HUB_URL,
    },
    occurrences,
  };
}

/** Backwards-compatible single-event view for the always-visible official card. */
export async function getNextOfficialEvent(now: Date = new Date()): Promise<NextOfficialEventView> {
  return (await getOfficialOverview(now)).view;
}

/** The complete schedule, including every live window. */
export async function getOfficialSchedule(now: Date = new Date()): Promise<Occurrence[]> {
  return (await getOfficialOverview(now)).occurrences;
}
