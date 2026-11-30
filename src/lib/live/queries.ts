import { createClient } from "@/lib/supabase/server";
import type { EventRecord } from "@/lib/event/types";
import type { AnnouncementRecord } from "@/lib/m8/types";
import { getEventStatus } from "@/lib/time/zone";

export type PartnerLiveEvent = {
  external_id: string;
  title: string;
  description: string | null;
  image_url: string | null;
  starts_at: string | null;
  ends_at: string | null;
  event_url: string | null;
};

export type LiveSnapshot = {
  now: number;
  current: EventRecord | null;
  next: EventRecord | null;
  activeEvents: EventRecord[];
  spotlight: EventRecord | null;
  /** An explicitly pinned event, even when another event is live. */
  pinned: EventRecord | null;
  /** Every upcoming event, soonest first. */
  scheduled: EventRecord[];
  partnerEvents: PartnerLiveEvent[];
  updates: AnnouncementRecord[];
};

/**
 * Live board data.
 *
 * `current` is an event whose window contains "now" (start <= now <= end),
 * `next` is the soonest event that has not finished. Both are derived from
 * stored UTC timestamps, never from a manual "live" flag.
 */
export async function getLiveSnapshot(): Promise<LiveSnapshot> {
  const supabase = await createClient();
  if (!supabase) {
    return { now: Date.now(), current: null, next: null, activeEvents: [], spotlight: null, pinned: null, scheduled: [], partnerEvents: [], updates: [] };
  }

  const now = Date.now();

  const { data: events } = await supabase
    .from("events")
    .select("*")
    .eq("status", "published")
    .eq("review_status", "approved")
    .eq("is_enabled", true)
    .not("starts_at", "is", null)
    .order("starts_at", { ascending: true })
    .limit(1000);

  const list = (events ?? []) as EventRecord[];
  const byPriorityThenStart = (a: EventRecord, b: EventRecord) => {
    if (Boolean(a.is_featured) !== Boolean(b.is_featured)) return a.is_featured ? -1 : 1;
    return new Date(a.starts_at ?? 0).getTime() - new Date(b.starts_at ?? 0).getTime();
  };
  const live = list
    .filter((event) => getEventStatus(event, now) === "live")
    .sort(byPriorityThenStart);
  const scheduled = list
    .filter((event) => getEventStatus(event, now) === "scheduled")
    .sort(byPriorityThenStart);

  const pinned =
    [...live, ...scheduled]
      .filter((event) => Boolean(event.is_featured))
      .sort((a, b) => new Date(a.starts_at ?? 0).getTime() - new Date(b.starts_at ?? 0).getTime())[0] ??
    null;

  const nowIso = new Date(now).toISOString();
  const [{ data: updates }, { data: partnerRows }] = await Promise.all([
    supabase
      .from("announcements")
      .select("*")
      .eq("status", "published")
      .eq("is_enabled", true)
      .order("pinned", { ascending: false })
      .order("published_at", { ascending: false })
      .limit(3),
    supabase
      .from("discord_events")
      .select("external_id,title,description,image_url,starts_at,ends_at,event_url")
      .or(`starts_at.gte.${nowIso},ends_at.gte.${nowIso},and(ends_at.is.null,starts_at.lte.${nowIso})`)
      .order("starts_at", { ascending: true, nullsFirst: false })
      .limit(100),
  ]);
  const partnerEvents = ((partnerRows ?? []) as PartnerLiveEvent[]).filter((event) => {
    if (!event.starts_at) return false;
    const start = new Date(event.starts_at).getTime();
    const end = event.ends_at ? new Date(event.ends_at).getTime() : Number.POSITIVE_INFINITY;
    return Number.isFinite(start) && (start > now || now <= end);
  });

  return {
    now,
    current: live[0] ?? null,
    next: scheduled[0] ?? null,
    activeEvents: live,
    spotlight: live[0] ?? scheduled.find((event) => event.is_featured) ?? null,
    pinned,
    scheduled,
    partnerEvents,
    updates: (updates ?? []) as AnnouncementRecord[],
  };
}
