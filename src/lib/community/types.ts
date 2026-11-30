import type { EventHelperPermission, EventHelperStatus } from "./permissions";
import type { RegistrationStatus } from "@/lib/event/types";

export type EventAccess = {
  is_creator: boolean;
  is_staff: boolean;
  permissions: EventHelperPermission[];
};

export type EventHelper = {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  permissions: EventHelperPermission[];
  status: EventHelperStatus;
  accepted_at: string;
};

export type EventHelperInviteState = "active" | "accepted" | "revoked" | "expired";

export type EventHelperInvite = {
  id: string;
  created_by: string | null;
  permissions: EventHelperPermission[];
  expires_at: string;
  accepted_at: string | null;
  accepted_by: string | null;
  revoked_at: string | null;
  created_at: string;
  state: EventHelperInviteState;
};

export type EventRosterEntry = {
  user_id: string;
  display_name: string;
  sot_gamertag: string | null;
  avatar_url: string | null;
  status: RegistrationStatus;
  checked_in_at: string | null;
};

export type EventHelperInvitePreview = {
  event_id: string;
  event_title: string;
  starts_at: string | null;
  permissions: EventHelperPermission[];
  expires_at: string;
  state: EventHelperInviteState;
};
