export type EventStatus = "draft" | "published" | "cancelled" | "completed";
export type EventReviewStatus = "pending" | "approved" | "rejected";
export type EventType =
  | "fight_nights"
  | "last_ship_standing"
  | "fleet_night"
  | "treasure_hunt"
  | "stream_night"
  | "community_challenge"
  // Legacy values kept so existing rows still type-check and render.
  | "pvp_tournament"
  | "new_captain_orientation";
export type RsvpStatus = "going" | "maybe" | "cant_go";
export type RegistrationStatus = "registered" | "waitlisted" | "cancelled";
export type EventPinRequestStatus = "none" | "pending" | "approved" | "rejected";

export type EventRecord = {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  event_type: EventType | null;
  region: string | null;
  platform: string | null;
  timezone: string;
  starts_at: string | null;
  ends_at: string | null;
  location: string | null;
  discord_event_url: string | null;
  image_url: string | null;
  max_attendees: number | null;
  registration_format: "solo" | "crew";
  crew_main_size: number | null;
  crew_substitutes_allowed: boolean;
  crew_max_substitutes: number;
  crew_max_total_size: number | null;
  registration_closes_at: string | null;
  status: EventStatus;
  review_status: EventReviewStatus;
  is_featured?: boolean;
  pin_request_status?: EventPinRequestStatus;
  pin_requested_pin?: boolean | null;
  pin_requested_by?: string | null;
  pin_requested_at?: string | null;
  pin_reviewed_by?: string | null;
  pin_reviewed_at?: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type EventFilters = {
  type: string;
  region: string;
  platform: string;
  date: string;
  status: string;
  /** "upcoming" | "past" | "" (no time filter). */
  when: string;
};
