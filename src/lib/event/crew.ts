import type { EventRecord, RegistrationStatus } from "@/lib/event/types";

export type EventCrewMemberType = "main" | "substitute";

export type EventCrewRosterRow = {
  crew_id: string;
  event_id: string;
  crew_name: string;
  crew_status: RegistrationStatus;
  captain_id: string;
  captain_display_name: string;
  captain_avatar_url: string | null;
  member_user_id: string;
  member_display_name: string;
  member_avatar_url: string | null;
  member_type: EventCrewMemberType;
  checked_in_at: string | null;
  checked_in_by: string | null;
  member_since: string;
};

export type EventCrewGroup = {
  id: string;
  name: string;
  status: RegistrationStatus;
  captainId: string;
  captainDisplayName: string;
  captainAvatarUrl: string | null;
  members: EventCrewRosterRow[];
  mainCount: number;
  substituteCount: number;
};

export type PublicEventRosterEntry = {
  display_name: string;
  sot_gamertag: string;
  avatar_url: string | null;
  registration_status: RegistrationStatus;
  crew_name: string | null;
  crew_role: "captain" | "main" | "substitute" | null;
};

export type CrewCandidate = {
  user_id: string;
  display_name: string;
  sot_gamertag: string | null;
  avatar_url: string | null;
};

export function isCrewEvent(
  event: Pick<EventRecord, "registration_closes_at" | "registration_format">,
): boolean {
  return Boolean(event.registration_closes_at && event.registration_format === "crew");
}

export function crewMaxTotal(
  event: Pick<EventRecord, "crew_main_size" | "crew_substitutes_allowed" | "crew_max_substitutes" | "crew_max_total_size">,
): number {
  return (
    event.crew_max_total_size ??
    (event.crew_main_size ?? 0) +
      (event.crew_substitutes_allowed ? event.crew_max_substitutes : 0)
  );
}

export function groupCrewRoster(rows: EventCrewRosterRow[]): EventCrewGroup[] {
  const groups = new Map<string, EventCrewGroup>();

  for (const row of rows) {
    let group = groups.get(row.crew_id);
    if (!group) {
      group = {
        id: row.crew_id,
        name: row.crew_name,
        status: row.crew_status,
        captainId: row.captain_id,
        captainDisplayName: row.captain_display_name,
        captainAvatarUrl: row.captain_avatar_url,
        members: [],
        mainCount: 0,
        substituteCount: 0,
      };
      groups.set(row.crew_id, group);
    }
    group.members.push(row);
    if (row.member_type === "main") group.mainCount += 1;
    else group.substituteCount += 1;
  }

  return [...groups.values()];
}

export function memberTypeLabel(type: EventCrewMemberType): string {
  return type === "main" ? "Main crew" : "Substitute";
}
