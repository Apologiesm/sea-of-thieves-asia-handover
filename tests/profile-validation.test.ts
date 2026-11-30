import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeSotGamertag,
  profileSaveSchema,
  sotGamertagError,
} from "../src/lib/profile.ts";

const valid = {
  display_name: "Sea Wolf",
  sot_gamertag: "Sea Wolf",
  avatar_roster_visible: false,
  region: "Southeast Asia",
  preferred_language: "English",
  platform: "xbox",
  twitch_url: "",
  youtube_url: "",
};

test("gamertags accept real pirate names and normalize spacing", () => {
  assert.equal(normalizeSotGamertag("  Sea   Wolf  "), "Sea Wolf");
  assert.equal(sotGamertagError("Sea Wolf"), null);
  assert.equal(sotGamertagError("O'Malley-Jones"), null);
  assert.equal(sotGamertagError("海盗_77"), null);
});

test("gamertags reject placeholders, numbers, repetition, and bad characters", () => {
  assert.match(sotGamertagError("ab") ?? "", /3 and 24/);
  assert.match(sotGamertagError("placeholder") ?? "", /placeholder/);
  assert.match(sotGamertagError("9876543") ?? "", /only numbers/);
  assert.match(sotGamertagError("aaaaa") ?? "", /repetitive/);
  assert.match(sotGamertagError("bad<tag") ?? "", /letters, numbers/);
  assert.match(sotGamertagError("x".repeat(25)) ?? "", /3 and 24/);
});

test("a blank gamertag is allowed while not registering", () => {
  const parsed = profileSaveSchema.safeParse({ ...valid, sot_gamertag: "   " });
  assert.equal(parsed.success, true);
  if (parsed.success) assert.equal(parsed.data.sot_gamertag, null);
});

test("display name and optional private fields are normalized", () => {
  const parsed = profileSaveSchema.safeParse({
    ...valid,
    display_name: "  Sea   Wolf ",
    region: "  ",
    preferred_language: " English ",
    twitch_url: " https://www.twitch.tv/seawolf ",
  });
  assert.equal(parsed.success, true);
  if (!parsed.success) return;
  assert.equal(parsed.data.display_name, "Sea Wolf");
  assert.equal(parsed.data.region, null);
  assert.equal(parsed.data.preferred_language, "English");
  assert.equal(parsed.data.twitch_url, "https://www.twitch.tv/seawolf");
});

test("normalized profile output can be saved again as an API payload", () => {
  const first = profileSaveSchema.safeParse({
    ...valid,
    sot_gamertag: "   ",
    region: " ",
    preferred_language: "",
    platform: "",
    twitch_url: "",
    youtube_url: "",
  });
  assert.equal(first.success, true);
  if (!first.success) return;

  const second = profileSaveSchema.safeParse(first.data);
  assert.equal(second.success, true);
  if (!second.success) return;
  assert.equal(second.data.sot_gamertag, null);
  assert.equal(second.data.region, null);
  assert.equal(second.data.platform, null);
});

test("invalid platform and social URLs are rejected", () => {
  assert.equal(profileSaveSchema.safeParse({ ...valid, platform: "nintendo" }).success, false);
  assert.equal(profileSaveSchema.safeParse({ ...valid, twitch_url: "http://twitch.tv/x" }).success, false);
  assert.equal(profileSaveSchema.safeParse({ ...valid, youtube_url: "https://example.com/x" }).success, false);
});

test("private identity fields cannot be submitted through the profile form", () => {
  const parsed = profileSaveSchema.safeParse({
    ...valid,
    email: "pirate@example.com",
    discord_id: "123",
    discord_username: "pirate",
  });
  assert.equal(parsed.success, false);
});
