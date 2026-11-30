import test from "node:test";
import assert from "node:assert/strict";

import { nextBoundaryMs } from "../src/lib/time/next-boundary.ts";

const NOW = Date.parse("2026-11-25T12:00:00.000Z");

test("the next event boundary ignores past, missing and invalid values", () => {
  const next = nextBoundaryMs(
    [null, undefined, "not-a-date", "2026-11-25T11:00:00.000Z", "2026-11-25T17:00:00.000Z"],
    NOW,
  );
  assert.equal(next, Date.parse("2026-11-25T17:00:00.000Z"));
});

test("the closest future boundary wins regardless of list order", () => {
  const next = nextBoundaryMs(
    ["2026-11-26T10:00:00.000Z", "2026-11-25T13:00:00.000Z", "2026-11-25T18:00:00.000Z"],
    NOW,
  );
  assert.equal(next, Date.parse("2026-11-25T13:00:00.000Z"));
});

test("no future boundary means no scheduled refresh target", () => {
  assert.equal(nextBoundaryMs([], NOW), null);
  assert.equal(nextBoundaryMs(["2026-11-24T10:00:00.000Z"], NOW), null);
});
