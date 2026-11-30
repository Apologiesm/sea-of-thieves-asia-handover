import test from "node:test";
import assert from "node:assert/strict";
import { crewFailure } from "../src/lib/event/crew-errors.ts";

test("crew guard messages become stable member and manager responses", () => {
  const cases = [
    ["registration management permission required", "You do not have permission to manage this crew.", 403],
    ["the crew captain cannot be removed or demoted", "The crew captain cannot be removed or demoted.", 403],
    ["crew member not found", "Crew or crew member not found.", 404],
    ["registration has closed", "Registration has closed. Ask an event organizer, Staff member, or authorized helper to correct the crew.", 409],
    ["the crew is withdrawn", "This crew is withdrawn. Reinstate it before changing its roster.", 409],
    ["event is full", "The event is full. Capacity counts all active crew members, including substitutes.", 409],
    ["waitlist is only available when the event is full", "A spot is available. Try reinstating the crew again.", 409],
    ["waitlist is only available for capacity-limited events", "This event does not use a waitlist.", 409],
    ["registered crew cannot move itself to the waitlist", "A registered crew cannot move itself to the waitlist. Withdraw the crew first if it cannot attend.", 409],
    ["substitutes are not allowed for this event", "substitutes are not allowed for this event", 400],
    ["this user is already a member of another crew", "this user is already a member of another crew", 409],
  ] as const;

  for (const [message, expected, status] of cases) {
    assert.deepEqual(crewFailure(message), { error: expected, status });
  }
});

test("unknown crew database text never reaches the caller", () => {
  const mapped = crewFailure("permission denied for table event_crew_members");
  assert.deepEqual(mapped, { error: "Could not update the crew. Please try again.", status: 400 });
  assert.equal(mapped.error.includes("permission denied"), false);
});
