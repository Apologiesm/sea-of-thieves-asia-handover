import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBundleCsv,
  buildRosterCsv,
  buildRosterWorkbook,
  csvCell,
  rosterFilename,
  type EventExportBundle,
  type EventRosterExportRow,
} from "../src/lib/community/roster-export.ts";

const row: EventRosterExportRow = {
  display_name: "Pirate, Anne",
  sot_gamertag: "Anne \"Storm\" Tide",
  crew_name: "Night Watch",
  crew_role: "captain",
  status: "registered",
  checked_in_at: "2026-11-21T10:05:00.000Z",
};

test("roster CSV has a stable header, UTC check-in, and escaped fields", () => {
  const csv = buildRosterCsv([row]);
  assert.equal(
    csv,
    [
      "Display name,Gamertag,Crew,Crew role,Status,Checked in",
      '"Pirate, Anne","Anne ""Storm"" Tide",Night Watch,Captain,Registered,2026-11-21 10:05 UTC',
      "",
    ].join("\r\n"),
  );
});

test("roster CSV protects spreadsheet formula injection", () => {
  assert.equal(csvCell("=1+1"), "'=1+1");
  assert.equal(csvCell("+SUM(A1:A2)"), "'+SUM(A1:A2)");
  assert.equal(csvCell("-1+2"), "'-1+2");
  assert.equal(csvCell("@cmd"), "'@cmd");
  assert.equal(csvCell("  =cmd"), "'  =cmd");
  assert.equal(csvCell(null), "");
});

test("roster CSV renders waitlisted and cancelled status labels", () => {
  const csv = buildRosterCsv([
    { ...row, status: "waitlisted", checked_in_at: null },
    { ...row, status: "cancelled", checked_in_at: null },
  ]);
  assert.match(csv, /Waitlisted/);
  assert.match(csv, /Cancelled/);
  assert.equal(csv.includes("registered"), false);
});

test("roster filenames are safe and event-scoped", () => {
  assert.equal(
    rosterFilename("Sea of Thieves: Asia Night!", "f1000000-0000-4000-8000-000000000001"),
    "sea-of-thieves-asia-night-roster-f1000000.csv",
  );
  assert.equal(
    rosterFilename("", "f1000000-0000-4000-8000-000000000001"),
    "event-roster-f1000000.csv",
  );
});


const bundle: EventExportBundle = {
  event: {
    id: "f1000000-0000-4000-8000-000000000001",
    title: "Asia Night",
    starts_at: "2026-11-21T10:00:00.000Z",
    ends_at: "2026-11-21T12:00:00.000Z",
    timezone: "Asia/Singapore",
    region: "Asia",
    platform: "Crossplay",
    location: "The Sea",
    status: "published",
    registration_format: "crew",
    registration_closes_at: "2026-11-21T09:00:00.000Z",
    max_attendees: 8,
    organizer_name: "Captain Anne",
    created_at: "2026-11-01T00:00:00.000Z",
  },
  contacts_allowed: true,
  rows: [
    {
      ...row,
      entry_type: "crew",
      registered_at: "2026-11-02T10:00:00.000Z",
      waitlist_position: null,
    },
    {
      ...row,
      display_name: "=HYPERLINK()",
      status: "waitlisted",
      checked_in_at: null,
      entry_type: "solo",
      registered_at: "2026-11-03T10:00:00.000Z",
      waitlist_position: 1,
    },
  ],
  contacts: [
    {
      display_name: "Pirate, Anne",
      sot_gamertag: "Anne \"Storm\" Tide",
      discord_username: "anne",
      email: "anne@example.com",
      region: "Asia",
      platform: "Xbox",
      preferred_language: "English",
      status: "registered",
      crew_name: "Night Watch",
    },
  ],
};

function readStoredZip(buffer: Buffer): Map<string, string> {
  const files = new Map<string, string>();
  let offset = 0;
  while (offset + 30 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const size = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const name = buffer.subarray(nameStart, nameStart + nameLength).toString("utf8");
    files.set(name, buffer.subarray(dataStart, dataStart + size).toString("utf8"));
    offset = dataStart + size;
  }
  return files;
}

test("organizer workbook is a valid stored ZIP with the expected sheets", () => {
  const workbook = buildRosterWorkbook(bundle, new Date("2026-11-21T12:00:00.000Z"));
  assert.equal(workbook.subarray(0, 2).toString("ascii"), "PK");
  const files = readStoredZip(workbook);
  assert.ok(files.has("[Content_Types].xml"));
  assert.ok(files.has("xl/workbook.xml"));
  assert.ok(files.has("xl/worksheets/sheet5.xml"));

  const workbookXml = files.get("xl/workbook.xml") ?? "";
  for (const name of [
    "Event summary",
    "Solo registrations",
    "Crew registrations",
    "Waitlist",
    "Contact details",
  ]) {
    assert.match(workbookXml, new RegExp('name="' + name + '"'));
  }

  const contacts = files.get("xl/worksheets/sheet5.xml") ?? "";
  assert.match(contacts, /Verified email/);
  assert.match(contacts, /anne@example.com/);
  assert.match(contacts, /<pane ySplit="1"/);
  assert.match(contacts, /<autoFilter ref="A1:I2"\/>/);
});

test("workbook keeps formula-like text inert and owner-only contacts omitted for helpers", () => {
  const workbook = buildRosterWorkbook(bundle, new Date("2026-11-21T12:00:00.000Z"));
  const files = readStoredZip(workbook);
  const waitlist = files.get("xl/worksheets/sheet4.xml") ?? "";
  assert.match(waitlist, /t="inlineStr"/);
  assert.match(waitlist, /=HYPERLINK\(\)/);
  assert.equal(waitlist.includes("<f>"), false);
  assert.equal(files.has("xl/worksheets/sheet6.xml"), false);

  const helperWorkbook = buildRosterWorkbook(
    { ...bundle, contacts_allowed: false, contacts: [] },
    new Date("2026-11-21T12:00:00.000Z"),
  );
  const helperFiles = readStoredZip(helperWorkbook);
  assert.equal(helperFiles.has("xl/worksheets/sheet5.xml"), false);
  assert.equal(
    [...helperFiles.values()].some((xml) => xml.includes("anne@example.com")),
    false,
  );
});

test("bundle CSV stays roster-only and filenames switch extension", () => {
  const csv = buildBundleCsv(bundle);
  assert.match(csv, /Pirate, Anne/);
  assert.equal(csv.includes("anne@example.com"), false);
  assert.equal(
    rosterFilename("Asia Night", "f1000000-0000-4000-8000-000000000001", "xlsx"),
    "asia-night-roster-f1000000.xlsx",
  );
});
