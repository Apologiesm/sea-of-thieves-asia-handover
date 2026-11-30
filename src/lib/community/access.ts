import type { SupabaseClient } from "@supabase/supabase-js";
import type { EventRecord } from "@/lib/event/types";
import {
  ALL_EVENT_HELPER_PERMISSIONS,
  isEventHelperPermission,
  type EventHelperPermission,
} from "./permissions";
import type { EventAccess } from "./types";

export type EventContext = {
  event: EventRecord;
  access: EventAccess;
  helper: { permissions: EventHelperPermission[]; status: string } | null;
};

async function isAdmin(supabase: SupabaseClient): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_admin");
  return !error && data === true;
}

/**
 * Resolve the signed-in user's event workspace access. A user gets access only
 * as the event creator, an active helper, or an admin who is an active helper.
 * Revoked helpers lose the event immediately because their row is not active.
 */
export async function getEventContextForUser(
  supabase: SupabaseClient,
  userId: string,
  eventId: string,
): Promise<EventContext | null> {
  const { data, error } = await supabase
    .from("events")
    .select("*")
    .eq("id", eventId)
    .maybeSingle();

  if (error || !data) return null;

  const event = data as EventRecord;
  const staff = await isAdmin(supabase);

  if (event.created_by === userId) {
    return {
      event,
      access: { is_creator: true, is_staff: staff, permissions: [...ALL_EVENT_HELPER_PERMISSIONS] },
      helper: null,
    };
  }

  const { data: helper, error: helperError } = await supabase
    .from("event_helpers")
    .select("permissions, status")
    .eq("event_id", eventId)
    .eq("user_id", userId)
    .maybeSingle();

  if (helperError || !helper || helper.status !== "active") return null;

  const rawPermissions = Array.isArray(helper.permissions) ? helper.permissions : [];
  const permissions = rawPermissions.filter(isEventHelperPermission);

  return {
    event,
    access: {
      is_creator: false,
      is_staff: staff,
      permissions: staff ? [...ALL_EVENT_HELPER_PERMISSIONS] : permissions,
    },
    helper: { permissions, status: helper.status },
  };
}

export async function requireEventPermission(
  supabase: SupabaseClient,
  userId: string,
  eventId: string,
  permission: EventHelperPermission,
): Promise<EventContext | null> {
  const context = await getEventContextForUser(supabase, userId, eventId);
  if (!context) return null;
  if (!context.access.permissions.includes(permission)) return null;
  return context;
}
