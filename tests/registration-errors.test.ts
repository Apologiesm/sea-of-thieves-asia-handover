import test from "node:test";
import assert from "node:assert/strict";
import { registrationFailure } from "../src/lib/event/registration-errors.ts";

const fallback = "Could not register for this event. Please try again.";

test("registration trigger errors become readable member messages", () => {
  const cases = [
    ["event is full", "This event is full.", 409],
    ["waitlist is only available when the event is full", "A spot is available. Try registering again.", 409],
    ["waitlist is only available for capacity-limited events", "This event does not use a waitlist.", 409],
    ["a solo waitlist is not available for a crew event", "This event uses crew registration. Register or join a crew instead.", 409],
    ["Sea of Thieves gamertag is required to register for this event", "Add a Sea of Thieves gamertag in your profile settings before registering.", 409],
    ["registration has closed", "Registration has closed.", 409],
    ["already registered", "You are already registered for this event.", 409],
    ["registration is not open for this event", "Registration is not open for this event.", 409],
    ["registration changes are closed", "Registration changes are closed.", 409],
    ["this event uses crew registration", "This event uses crew registration. Register or join a crew instead.", 409],
    ["already registered with a crew", "You are already registered in a crew for this event.", 409],
  ] as const;

  for (const [message, expected, status] of cases) {
    assert.deepEqual(registrationFailure(message, "P0001", fallback), { error: expected, status });
  }
});

test("a duplicate-key code is an already-registered message", () => {
  assert.deepEqual(registrationFailure("duplicate key value violates unique constraint", "23505", fallback), {
    error: "You are already registered for this event.",
    status: 409,
  });
});

test("unknown database text never reaches the member", () => {
  const mapped = registrationFailure("permission denied for table event_registrations", "42501", fallback);
  assert.deepEqual(mapped, { error: fallback, status: 500 });
  assert.equal(mapped.error.includes("permission denied"), false);
});
