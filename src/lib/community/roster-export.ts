import type { RegistrationStatus } from "@/lib/event/types";
import { buildWorkbook, type WorkbookSheet } from "./xlsx.ts";

export type EventRosterExportRow = {
  display_name: string;
  sot_gamertag: string;
  crew_name: string | null;
  crew_role: string | null;
  status: RegistrationStatus;
  checked_in_at: string | null;
};

export type EventExportParticipant = EventRosterExportRow & {
  entry_type: "solo" | "crew";
  registered_at: string | null;
  waitlist_position: number | null;
};

export type EventExportContact = {
  display_name: string;
  sot_gamertag: string;
  discord_username: string | null;
  email: string | null;
  region: string | null;
  platform: string | null;
  preferred_language: string | null;
  status: RegistrationStatus;
  crew_name: string | null;
};

export type EventExportBundle = {
  event: {
    id: string;
    title: string;
    starts_at: string | null;
    ends_at: string | null;
    timezone: string | null;
    region: string | null;
    platform: string | null;
    location: string | null;
    status: string;
    registration_format: string;
    registration_closes_at: string | null;
    max_attendees: number | null;
    organizer_name: string | null;
    created_at: string;
  };
  contacts_allowed: boolean;
  rows: EventExportParticipant[];
  contacts: EventExportContact[];
};

const STATUS_LABELS: Record<RegistrationStatus, string> = {
  registered: "Registered",
  waitlisted: "Waitlisted",
  cancelled: "Cancelled",
};

const ROLE_LABELS: Record<string, string> = {
  captain: "Captain",
  main: "Main crew",
  substitute: "Substitute",
};

const ENTRY_LABELS: Record<EventExportParticipant["entry_type"], string> = {
  solo: "Solo",
  crew: "Crew",
};

function formatCheckIn(iso: string | null): string {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

function formatDateTime(iso: string | null): string {
  return formatCheckIn(iso);
}


function roleLabel(value: string | null): string {
  return value ? ROLE_LABELS[value] ?? value : "";
}

// Excel treats a leading =, +, -, or @ as a formula. Prefix a single quote
// before the cell is quoted so exported names and gamertags stay text.
export function csvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[\s]*[=+\-@\t\r]/.test(text)) text = "'" + text;
  if (/[",\r\n]/.test(text)) text = '"' + text.replace(/"/g, '""') + '"';
  return text;
}

export function buildRosterCsv(rows: EventRosterExportRow[]): string {
  const lines = [
    ["Display name", "Gamertag", "Crew", "Crew role", "Status", "Checked in"],
    ...rows.map((row) => [
      row.display_name,
      row.sot_gamertag,
      row.crew_name ?? "",
      roleLabel(row.crew_role),
      STATUS_LABELS[row.status] ?? row.status,
      formatCheckIn(row.checked_in_at),
    ]),
  ];

  return lines.map((line) => line.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function buildBundleCsv(bundle: EventExportBundle): string {
  return buildRosterCsv(
    bundle.rows.map((row) => ({
      display_name: row.display_name,
      sot_gamertag: row.sot_gamertag,
      crew_name: row.crew_name,
      crew_role: row.crew_role,
      status: row.status,
      checked_in_at: row.checked_in_at,
    })),
  );
}

function summaryRows(bundle: EventExportBundle, generatedAt: Date): (string | number)[][] {
  const event = bundle.event;
  const registered = bundle.rows.filter((row) => row.status === "registered");
  const waitlisted = bundle.rows.filter((row) => row.status === "waitlisted");
  const checkedIn = registered.filter((row) => row.checked_in_at);
  const format = event.registration_format === "crew" ? "Crew" : "Solo";

  return [
    ["Field", "Value"],
    ["Event", event.title],
    ["Status", event.status === "published" ? "Published" : "Draft"],
    ["Starts (UTC)", formatDateTime(event.starts_at)],
    ["Ends (UTC)", formatDateTime(event.ends_at)],
    ["Event timezone", event.timezone ?? ""],
    ["Region", event.region ?? ""],
    ["Platform", event.platform ?? ""],
    ["Location", event.location ?? ""],
    ["Registration format", format],
    ["Registration closes (UTC)", formatDateTime(event.registration_closes_at)],
    ["Capacity", event.max_attendees ?? "No limit"],
    ["Registered participants", registered.length],
    ["Waitlisted participants", waitlisted.length],
    ["Checked in", checkedIn.length],
    ["Organizer", event.organizer_name ?? ""],
    ["Contact details included", bundle.contacts_allowed ? "Yes" : "No - Helpers do not receive private contact details"],
    ["Generated (UTC)", formatDateTime(generatedAt.toISOString())],
  ];
}

export function buildRosterWorkbook(bundle: EventExportBundle, generatedAt = new Date()): Buffer {
  const registered = bundle.rows.filter((row) => row.status === "registered");
  const waitlisted = bundle.rows.filter((row) => row.status === "waitlisted");

  const sheets: WorkbookSheet[] = [
    {
      name: "Event summary",
      rows: summaryRows(bundle, generatedAt),
      widths: [28, 52],
      freezeHeader: true,
    },
    {
      name: "Solo registrations",
      rows: [
        ["Display name", "Gamertag", "Registered (UTC)", "Checked in (UTC)"],
        ...registered
          .filter((row) => row.entry_type === "solo")
          .map((row) => [
            row.display_name,
            row.sot_gamertag,
            formatDateTime(row.registered_at),
            formatDateTime(row.checked_in_at),
          ]),
      ],
      widths: [28, 26, 22, 22],
      freezeHeader: true,
      autoFilter: true,
    },
    {
      name: "Crew registrations",
      rows: [
        ["Crew", "Crew role", "Display name", "Gamertag", "Registered (UTC)", "Checked in (UTC)"],
        ...registered
          .filter((row) => row.entry_type === "crew")
          .map((row) => [
            row.crew_name ?? "",
            roleLabel(row.crew_role),
            row.display_name,
            row.sot_gamertag,
            formatDateTime(row.registered_at),
            formatDateTime(row.checked_in_at),
          ]),
      ],
      widths: [26, 16, 28, 26, 22, 22],
      freezeHeader: true,
      autoFilter: true,
    },
    {
      name: "Waitlist",
      rows: [
        ["Position", "Type", "Display name", "Gamertag", "Crew", "Crew role", "On waitlist (UTC)"],
        ...waitlisted.map((row, index) => [
          row.waitlist_position ?? index + 1,
          ENTRY_LABELS[row.entry_type],
          row.display_name,
          row.sot_gamertag,
          row.crew_name ?? "",
          roleLabel(row.crew_role),
          formatDateTime(row.registered_at),
        ]),
      ],
      widths: [12, 12, 28, 26, 26, 16, 22],
      freezeHeader: true,
      autoFilter: true,
    },
  ];

  if (bundle.contacts_allowed) {
    sheets.push({
      name: "Contact details",
      rows: [
        [
          "Display name",
          "Gamertag",
          "Discord username",
          "Verified email",
          "Region",
          "Platform",
          "Preferred language",
          "Status",
          "Crew",
        ],
        ...bundle.contacts.map((contact) => [
          contact.display_name,
          contact.sot_gamertag,
          contact.discord_username ?? "",
          contact.email ?? "",
          contact.region ?? "",
          contact.platform ?? "",
          contact.preferred_language ?? "",
          STATUS_LABELS[contact.status] ?? contact.status,
          contact.crew_name ?? "",
        ]),
      ],
      widths: [28, 26, 22, 34, 18, 14, 20, 14, 26],
      freezeHeader: true,
      autoFilter: true,
    });
  }

  return buildWorkbook(sheets);
}

export function rosterFilename(title: string | null, eventId: string, extension: "csv" | "xlsx" = "csv"): string {
  const slug = (title ?? "")
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, 60);
  return `${slug || "event"}-roster-${eventId.slice(0, 8)}.${extension}`;
}
