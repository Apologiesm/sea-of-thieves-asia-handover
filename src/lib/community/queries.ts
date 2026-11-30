import type { SupabaseClient } from "@supabase/supabase-js";
import type { EventCrewRosterRow } from "@/lib/event/crew";
import type { EventRecord } from "@/lib/event/types";
import {
  ALL_EVENT_HELPER_PERMISSIONS,
  hasPermission,
  isEventHelperPermission,
  type EventHelperPermission,
} from "./permissions";
import type {
  EventAccess,
  EventHelper,
  EventHelperInvite,
  EventHelperInvitePreview,
  EventRosterEntry,
} from "./types";
import { getEventContextForUser, type EventContext } from "./access";

export type CommunityEventSummary = {
  event: EventRecord;
  access: EventAccess;
  registeredCount: number | null;
  helperCount: number | null;
};

async function isAdmin(supabase: SupabaseClient): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_admin");
  return !error && data === true;
}

function sortByStart(a: EventRecord, b: EventRecord): number {
  const aTime = a.starts_at ? new Date(a.starts_at).getTime() : Number.POSITIVE_INFINITY;
  const bTime = b.starts_at ? new Date(b.starts_at).getTime() : Number.POSITIVE_INFINITY;
  if (aTime !== bTime) return aTime - bTime;
  return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
}

export async function listCommunityEvents(
  supabase: SupabaseClient,
  userId: string,
): Promise<CommunityEventSummary[]> {
  const { data: helperRows, error: helperError } = await supabase
    .from("event_helpers")
    .select("event_id, permissions, status")
    .eq("user_id", userId)
    .eq("status", "active");

  if (helperError) return [];

  const helperByEvent = new Map<string, EventHelperPermission[]>();
  for (const row of helperRows ?? []) {
    const raw = Array.isArray(row.permissions) ? row.permissions : [];
    helperByEvent.set(row.event_id, raw.filter(isEventHelperPermission));
  }

  const { data: created, error: createdError } = await supabase
    .from("events")
    .select("*")
    .eq("created_by", userId);

  if (createdError) return [];

  let assigned: EventRecord[] = [];
  if (helperByEvent.size > 0) {
    const { data, error } = await supabase
      .from("events")
      .select("*")
      .in("id", [...helperByEvent.keys()]);
    if (!error) assigned = (data ?? []) as EventRecord[];
  }

  const staff = await isAdmin(supabase);
  const byId = new Map<string, EventRecord>();
  for (const event of [...((created ?? []) as EventRecord[]), ...assigned]) {
    byId.set(event.id, event);
  }

  const events = [...byId.values()].sort(sortByStart);

  return Promise.all(
    events.map(async (event) => {
      const isCreator = event.created_by === userId;
      const permissions = isCreator
        ? [...ALL_EVENT_HELPER_PERMISSIONS]
        : staff
          ? [...ALL_EVENT_HELPER_PERMISSIONS]
          : (helperByEvent.get(event.id) ?? []);
      const access: EventAccess = { is_creator: isCreator, is_staff: staff, permissions };

      let registeredCount: number | null = null;
      if (hasPermission(access, "manage_registrations")) {
        if (event.registration_format === "crew" && event.registration_closes_at) {
          const { data, error } = await supabase.rpc("get_event_participant_count", {
            p_event_id: event.id,
          });
          if (!error) registeredCount = typeof data === "number" ? data : 0;
        } else {
          const { count, error } = await supabase
            .from("event_registrations")
            .select("*", { count: "exact", head: true })
            .eq("event_id", event.id)
            .eq("status", "registered");
          if (!error) registeredCount = count ?? 0;
        }
      }

      let helperCount: number | null = null;
      if (hasPermission(access, "manage_helpers")) {
        const { count, error } = await supabase
          .from("event_helpers")
          .select("*", { count: "exact", head: true })
          .eq("event_id", event.id)
          .eq("status", "active");
        if (!error) helperCount = count ?? 0;
      }

      return { event, access, registeredCount, helperCount };
    }),
  );
}

export type CommunityEventDetail = EventContext & {
  helpers: EventHelper[];
  invites: EventHelperInvite[];
  roster: EventRosterEntry[];
  crewRoster: EventCrewRosterRow[];
  participantCount: number | null;
};

export async function getCommunityEventDetail(
  supabase: SupabaseClient,
  userId: string,
  eventId: string,
): Promise<CommunityEventDetail | null> {
  const context = await getEventContextForUser(supabase, userId, eventId);
  if (!context) return null;

  let helpers: EventHelper[] = [];
  let invites: EventHelperInvite[] = [];
  let roster: EventRosterEntry[] = [];
  let crewRoster: EventCrewRosterRow[] = [];
  let participantCount: number | null = null;

  if (hasPermission(context.access, "manage_helpers")) {
    const [helperResult, inviteResult] = await Promise.all([
      supabase.rpc("get_event_helpers", { p_event_id: eventId }),
      supabase.rpc("list_event_helper_invites", { p_event_id: eventId }),
    ]);
    if (!helperResult.error) helpers = (helperResult.data ?? []) as EventHelper[];
    if (!inviteResult.error) invites = (inviteResult.data ?? []) as EventHelperInvite[];
  }

  if (hasPermission(context.access, "manage_registrations")) {
    if (context.event.registration_format === "crew" && context.event.registration_closes_at) {
      const [crewResult, countResult] = await Promise.all([
        supabase.rpc("get_event_crew_roster", { p_event_id: eventId }),
        supabase.rpc("get_event_participant_count", { p_event_id: eventId }),
      ]);
      if (!crewResult.error) crewRoster = (crewResult.data ?? []) as EventCrewRosterRow[];
      if (!countResult.error && typeof countResult.data === "number") {
        participantCount = countResult.data;
      }
    } else {
      const { data, error } = await supabase.rpc("get_event_roster", { p_event_id: eventId });
      if (!error) {
        roster = (data ?? []) as EventRosterEntry[];
        participantCount = roster.filter((entry) => entry.status === "registered").length;
      }
    }
  }

  return { ...context, helpers, invites, roster, crewRoster, participantCount };
}

export async function getHelperInvitePreview(
  supabase: SupabaseClient,
  tokenHash: string,
): Promise<EventHelperInvitePreview | null> {
  const { data, error } = await supabase.rpc("get_event_helper_invite_preview", {
    p_token_hash: tokenHash,
  });
  if (error) return null;
  const row = Array.isArray(data) ? data[0] : data;
  return row ? (row as EventHelperInvitePreview) : null;
}
