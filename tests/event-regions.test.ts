import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EVENT_REGIONS, isEventRegion } from "../src/lib/content/site-config.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const validationSource = read("../src/lib/event/validation.ts");

test("the event form offers exactly the seven public regions", () => {
  assert.deepEqual([...EVENT_REGIONS], [
    "Asia",
    "Central America",
    "Europe",
    "Middle East",
    "North America",
    "Pacific",
    "South America",
  ]);
});

test("every offered region is accepted and legacy values are rejected", () => {
  for (const region of EVENT_REGIONS) assert.equal(isEventRegion(region), true, region);
  for (const region of ["Southeast Asia", "East Asia", "South Asia", "Central Asia", "Oceania", "Atlantis", "europe"]) {
    assert.equal(isEventRegion(region), false, region);
  }
  assert.equal(isEventRegion(""), false);
});

test("event validation uses the shared region guard for input and filters", () => {
  assert.match(validationSource, /region:\s*line\(80\)\.refine\(/);
  assert.match(validationSource, /isEventRegion\(value\)/);
  assert.match(validationSource, /Choose a region from the list\./);
  assert.doesNotMatch(validationSource, /EVENT_REGIONS\.includes/);
});
