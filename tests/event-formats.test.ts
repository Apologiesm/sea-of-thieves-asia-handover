import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

const pickerSource = read("../src/lib/content/site-config.ts");
const validationSource = read("../src/lib/event/validation.ts");
const baseEnumSource = read("../supabase/migrations/0011_events.sql");
const formatsSource = read("../supabase/migrations/0033_community_event_formats.sql");

const pickerBlock = pickerSource.match(/export const EVENT_TYPES = \[([\s\S]*?)\] as const;/)?.[1] ?? "";
const picker = [...pickerBlock.matchAll(/\{\s*value:\s*"([^"]+)"/g)].map((match) => match[1]);

const validatorBlock = validationSource.match(/eventType:\s*z\.enum\(\[([\s\S]*?)\]\)/)?.[1] ?? "";
const validator = [...validatorBlock.matchAll(/"([^"]+)"/g)].map((match) => match[1]);

const baseEnumBlock = baseEnumSource.match(/create type public\.event_type as enum\s*\(([\s\S]*?)\);/)?.[1] ?? "";
const baseEnum = [...baseEnumBlock.matchAll(/'([^']+)'/g)].map((match) => match[1]);
const enumAdditions = [...formatsSource.matchAll(/alter type public\.event_type add value if not exists\s+'([^']+)'/g)].map((match) => match[1]);
const databaseEnum = [...new Set([...baseEnum, ...enumAdditions])];

test("the event picker and validator advertise the same formats", () => {
  assert.ok(picker.length >= 6, "picker parser found fewer than six formats");
  assert.ok(validator.length >= 6, "validator parser found fewer than six formats");
  assert.deepEqual([...picker].sort(), [...validator].sort());
});

test("the event picker and database enum contain the same formats", () => {
  assert.ok(picker.length >= 6, "picker parser found fewer than six formats");
  assert.ok(databaseEnum.length >= 6, "database parser found fewer than six formats");
  assert.deepEqual([...picker].sort(), [...databaseEnum].sort());
});

test("fight nights and last ship standing exist in all three sources", () => {
  for (const format of ["fight_nights", "last_ship_standing"]) {
    assert.ok(picker.includes(format), `${format} missing from the event picker`);
    assert.ok(validator.includes(format), `${format} missing from the validator`);
    assert.ok(databaseEnum.includes(format), `${format} missing from the database enum`);
  }
});

test("each parsed source contains at least six formats", () => {
  for (const [name, values] of Object.entries({ picker, validator, databaseEnum })) {
    assert.ok(values.length >= 6, `${name} parser found fewer than six formats`);
  }
});
