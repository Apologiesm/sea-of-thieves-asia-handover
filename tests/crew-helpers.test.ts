import test from "node:test";
import assert from "node:assert/strict";
import { crewMaxTotal, groupCrewRoster, isCrewEvent, memberTypeLabel, type EventCrewRosterRow } from "../src/lib/event/crew.ts";

const row = (overrides: Partial<EventCrewRosterRow>): EventCrewRosterRow => ({
  crew_id: "crew-1",
  event_id: "event-1",
  crew_name: "Alpha Crew",
  crew_status: "registered",
  captain_id: "captain-1",
  captain_display_name: "Captain",
  captain_avatar_url: null,
  member_user_id: "member-1",
  member_display_name: "Member",
  member_avatar_url: null,
  member_type: "main",
  checked_in_at: null,
  checked_in_by: null,
  member_since: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

test("only crew events with a deadline expose crew registration", () => {
  assert.equal(isCrewEvent({ registration_format: "crew", registration_closes_at: "2026-01-01T00:00:00.000Z" }), true);
  assert.equal(isCrewEvent({ registration_format: "crew", registration_closes_at: null }), false);
  assert.equal(isCrewEvent({ registration_format: "solo", registration_closes_at: "2026-01-01T00:00:00.000Z" }), false);
});

test("the database total wins, with a local fallback for old rows", () => {
  assert.equal(crewMaxTotal({ crew_main_size: 4, crew_substitutes_allowed: true, crew_max_substitutes: 2, crew_max_total_size: 6 }), 6);
  assert.equal(crewMaxTotal({ crew_main_size: 4, crew_substitutes_allowed: true, crew_max_substitutes: 2, crew_max_total_size: null }), 6);
  assert.equal(crewMaxTotal({ crew_main_size: 4, crew_substitutes_allowed: false, crew_max_substitutes: 2, crew_max_total_size: null }), 4);
});

test("roster grouping keeps main and substitute counts per crew", () => {
  const groups = groupCrewRoster([
    row({ member_user_id: "captain-1", member_display_name: "Captain", member_type: "main" }),
    row({ member_user_id: "member-2", member_display_name: "Main Two", member_type: "main" }),
    row({ member_user_id: "sub-1", member_display_name: "Sub One", member_type: "substitute" }),
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].mainCount, 2);
  assert.equal(groups[0].substituteCount, 1);
  assert.equal(groups[0].members.length, 3);
  assert.equal(memberTypeLabel("main"), "Main crew");
  assert.equal(memberTypeLabel("substitute"), "Substitute");
});
