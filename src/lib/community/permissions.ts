export const EVENT_HELPER_PERMISSIONS = [
  "manage_registrations",
  "manage_rounds_matches_scores",
  "manage_announcements",
  "export_event_data",
  "manage_helpers",
] as const;

export type EventHelperPermission = (typeof EVENT_HELPER_PERMISSIONS)[number];
export type EventHelperStatus = "active" | "revoked";

export const ALL_EVENT_HELPER_PERMISSIONS: EventHelperPermission[] = [
  ...EVENT_HELPER_PERMISSIONS,
];

export const PERMISSION_LABELS: Record<EventHelperPermission, string> = {
  manage_registrations: "Registrations & check-in",
  manage_rounds_matches_scores: "Rounds, matches & scores",
  manage_announcements: "Event announcements",
  export_event_data: "Export event data",
  manage_helpers: "Manage helpers",
};

export const PERMISSION_DESCRIPTIONS: Record<EventHelperPermission, string> = {
  manage_registrations: "See the roster, correct registration status, and check pirates in.",
  manage_rounds_matches_scores: "Reserved for a later phase; stored and audited only.",
  manage_announcements: "Reserved for a later phase; stored and audited only.",
  export_event_data: "Reserved for a later phase; stored and audited only.",
  manage_helpers: "Invite helpers and change their event permissions.",
};

/** Tools that actually exist this phase. Other permissions are stored for later. */
export const ACTIVE_EVENT_HELPER_PERMISSIONS: EventHelperPermission[] = [
  "manage_registrations",
  "manage_helpers",
];

export function isEventHelperPermission(value: unknown): value is EventHelperPermission {
  return typeof value === "string" && (EVENT_HELPER_PERMISSIONS as readonly string[]).includes(value);
}

export function hasPermission(
  access: { permissions: readonly EventHelperPermission[] },
  permission: EventHelperPermission,
): boolean {
  return access.permissions.includes(permission);
}

export function canGrantPermissions({
  isOrganizer,
  actorPermissions,
  nextPermissions,
}: {
  isOrganizer: boolean;
  actorPermissions: readonly EventHelperPermission[];
  nextPermissions: readonly EventHelperPermission[];
}): boolean {
  if (nextPermissions.length === 0) return false;
  if (new Set(nextPermissions).size !== nextPermissions.length) return false;
  if (!nextPermissions.every(isEventHelperPermission)) return false;
  if (isOrganizer) return true;
  if (!actorPermissions.includes("manage_helpers")) return false;
  if (nextPermissions.includes("manage_helpers")) return false;
  return nextPermissions.every((permission) => actorPermissions.includes(permission));
}

export function permissionLabel(permission: EventHelperPermission): string {
  return PERMISSION_LABELS[permission];
}
