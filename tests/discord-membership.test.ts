import test from "node:test";
import assert from "node:assert/strict";
import {
  checkDiscordGuildMembership,
  isCurrentGuildMembership,
} from "../src/lib/discord/membership.ts";
import {
  discordDisplayName,
  discordIdFromMetadata,
  isDefaultDisplayName,
  resolveDiscordId,
  sanitizeDiscordAvatarUrl,
} from "../src/lib/discord/identity.ts";

const GUILD = "902102549144948746";
const USER = "1260297396726792297";
const OTHER_USER = "358881166562033664";

function fakeFetch(statuses: number[]) {
  const calls: { url: string; authorization: string | null }[] = [];
  let index = 0;
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    calls.push({ url: String(input), authorization: headers.get("authorization") });
    const status = statuses[Math.min(index, statuses.length - 1)];
    index += 1;
    return new Response(null, { status });
  }) as typeof fetch;
  return { impl, calls };
}

test("a 200 from the guild member endpoint means the pirate is in the server", async () => {
  const { impl, calls } = fakeFetch([200]);
  const result = await checkDiscordGuildMembership(USER, {
    guildId: GUILD,
    botToken: "test-token",
    fetchImpl: impl,
    timeoutMs: 50,
  });

  assert.deepEqual(result, { status: "member", guildId: GUILD });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, new RegExp(`/guilds/${GUILD}/members/${USER}$`));
  assert.equal(calls[0].authorization, "Bot test-token");
});

test("a 404 plus a visible guild means the pirate is not a member", async () => {
  const { impl, calls } = fakeFetch([404, 200]);
  const result = await checkDiscordGuildMembership(USER, {
    guildId: GUILD,
    botToken: "test-token",
    fetchImpl: impl,
    timeoutMs: 50,
  });

  assert.deepEqual(result, { status: "not_member", guildId: GUILD });
  assert.equal(calls.length, 2);
  assert.match(calls[1].url, new RegExp(`/guilds/${GUILD}$`));
});

test("a 404 plus a missing guild is a configuration error, not a member verdict", async () => {
  const { impl } = fakeFetch([404, 404]);
  const result = await checkDiscordGuildMembership(USER, {
    guildId: GUILD,
    botToken: "test-token",
    fetchImpl: impl,
    timeoutMs: 50,
  });

  assert.equal(result.status, "unavailable");
  assert.equal(result.status === "unavailable" ? result.reason : null, "bot_not_in_guild");
});

test("Discord auth failures never become a negative membership result", async () => {
  const { impl } = fakeFetch([401]);
  const result = await checkDiscordGuildMembership(USER, {
    guildId: GUILD,
    botToken: "test-token",
    fetchImpl: impl,
    timeoutMs: 50,
  });

  assert.equal(result.status, "unavailable");
  assert.equal(result.status === "unavailable" ? result.reason : null, "discord_auth");
});

test("missing configuration and invalid ids do not call Discord", async () => {
  let calls = 0;
  const impl = (async () => {
    calls += 1;
    return new Response(null, { status: 200 });
  }) as typeof fetch;

  const missing = await checkDiscordGuildMembership(USER, {
    guildId: "",
    botToken: "",
    fetchImpl: impl,
  });
  const invalid = await checkDiscordGuildMembership("not-a-snowflake", {
    guildId: GUILD,
    botToken: "test-token",
    fetchImpl: impl,
  });

  assert.equal(missing.status, "unavailable");
  assert.equal(invalid.status, "unavailable");
  assert.equal(calls, 0);
});

test("the signed-in Discord identity wins over a stale stored profile id", () => {
  assert.equal(
    resolveDiscordId(
      { provider_id: OTHER_USER },
      { provider_id: USER },
      OTHER_USER,
    ),
    USER,
  );
  assert.equal(
    resolveDiscordId({}, { provider_id: OTHER_USER }, USER),
    OTHER_USER,
  );
  assert.equal(resolveDiscordId({}, {}, USER), USER);
  assert.equal(resolveDiscordId({}, {}, "not-a-snowflake"), null);
});

test("cached membership only counts for the configured guild", () => {
  const OLD_GUILD = "1529101658645200926";
  assert.equal(
    isCurrentGuildMembership({ guild_id: GUILD, is_member: true }, GUILD),
    true,
  );
  assert.equal(
    isCurrentGuildMembership({ guild_id: OLD_GUILD, is_member: true }, GUILD),
    false,
  );
  assert.equal(
    isCurrentGuildMembership({ guild_id: GUILD, is_member: false }, GUILD),
    false,
  );
  assert.equal(isCurrentGuildMembership(null, GUILD), false);
});

test("Discord profile metadata is normalized without trusting arbitrary avatars", () => {
  assert.equal(discordIdFromMetadata({ provider_id: USER }), USER);
  assert.equal(discordIdFromMetadata({ sub: USER }), USER);
  assert.equal(discordIdFromMetadata({ user_name: "Pirate" }), null);
  assert.equal(discordDisplayName({ user_name: "  Sea   Wolf  " }), "Sea Wolf");
  assert.equal(discordDisplayName({ user_name: "x" }), null);
  assert.equal(isDefaultDisplayName("Pirate 4f2a"), true);
  assert.equal(isDefaultDisplayName("Captain Alice"), false);
  assert.equal(
    sanitizeDiscordAvatarUrl("https://cdn.discordapp.com/avatars/123/abc.png?size=128"),
    "https://cdn.discordapp.com/avatars/123/abc.png?size=128",
  );
  assert.equal(sanitizeDiscordAvatarUrl("https://example.com/avatar.png"), null);
  assert.equal(sanitizeDiscordAvatarUrl("http://cdn.discordapp.com/avatars/123/abc.png"), null);
});
