import test from "node:test";
import assert from "node:assert/strict";
import { registrationClosesByStart } from "../src/lib/event/deadline.ts";

const startsAt = "2026-11-21T10:00:00.000Z";

test("registration may close at the start but not after it", () => {
  assert.equal(registrationClosesByStart(null, startsAt), true);
  assert.equal(registrationClosesByStart("2026-11-21T09:00:00.000Z", startsAt), true);
  assert.equal(registrationClosesByStart(startsAt, startsAt), true);
  assert.equal(registrationClosesByStart("2026-11-21T11:00:00.000Z", startsAt), false);
});
