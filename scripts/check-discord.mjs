import { existsSync } from "node:fs";

if (typeof process.loadEnvFile === "function" && existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const required = [
  "DISCORD_BOT_TOKEN",
  "DISCORD_CLIENT_ID",
  "DISCORD_GUILD_ID",
  "DISCORD_ADMIN_ROLE_ID",
  "DISCORD_OWNER_ROLE_ID",
];

const missing = required.filter((key) => !process.env[key]);
let failed = false;

function ok(message) {
  console.log(`[OK]   ${message}`);
}

function warn(message) {
  console.log(`[WARN] ${message}`);
}

function fail(message) {
  failed = true;
  console.log(`[FAIL] ${message}`);
}

async function discord(path) {
  const response = await fetch(`https://discord.com/api/v10${path}`, {
    headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}` },
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.json().catch(() => null);
  return { status: response.status, body };
}

console.log("Discord configuration check\n");

if (missing.length > 0) {
  fail(`missing environment values: ${missing.join(", ")}`);
}

if (process.env.DISCORD_CLIENT_SECRET) {
  ok("Discord client secret is present");
} else {
  warn("DISCORD_CLIENT_SECRET is not in this environment; set it in hosted Supabase if needed");
}

if (!process.env.DISCORD_BOT_TOKEN) {
  process.exitCode = 1;
  process.exit();
}

const me = await discord("/users/@me");
if (me.status !== 200) {
  fail(`bot token rejected by Discord (HTTP ${me.status})`);
  process.exitCode = 1;
  process.exit();
}
ok(`bot token works: ${me.body.username} (${me.body.id})`);

const app = await discord("/applications/@me");
if (app.status !== 200) {
  fail(`could not read application (HTTP ${app.status})`);
} else {
  const appId = String(app.body.id);
  if (appId !== process.env.DISCORD_CLIENT_ID) {
    fail(`bot token belongs to application ${appId}, but DISCORD_CLIENT_ID is ${process.env.DISCORD_CLIENT_ID}`);
  } else {
    ok(`bot and DISCORD_CLIENT_ID use application ${appId}`);
  }

  const flags = Number(app.body.flags ?? 0);
  const membersIntent = Boolean(flags & (1 << 15));
  if (membersIntent) ok("Server Members Intent is enabled");
  else fail("Server Members Intent is disabled (role sync and /sotafeed need it)");

  const redirects = Array.isArray(app.body.redirect_uris) ? app.body.redirect_uris : [];
  const localCallback = "http://127.0.0.1:54321/auth/v1/callback";
  const hostedCallback = redirects.some((uri) => uri.includes(".supabase.co/auth/v1/callback"));
  if (redirects.length === 0) {
    fail("no OAuth redirect URIs are registered; Discord login cannot complete");
  } else {
    ok("registered OAuth redirects: " + redirects.length);
    if (redirects.includes(localCallback)) ok("local OAuth callback is registered");
    else if (hostedCallback) warn("local OAuth callback is not registered; only hosted login will work");
    else warn("local OAuth callback is not registered: " + localCallback);
  }
}

const guildId = process.env.DISCORD_GUILD_ID;
const guilds = await discord("/users/@me/guilds");
if (guilds.status !== 200) {
  fail(`could not list bot guilds (HTTP ${guilds.status})`);
} else {
  const guild = guilds.body.find((entry) => entry.id === guildId);
  if (!guild) {
    fail(`bot is not in guild ${guildId}`);
  } else {
    ok(`bot is in guild ${guild.name ?? guildId}`);
    const permissions = BigInt(guild.permissions ?? "0");
    const viewChannel = (permissions & (1n << 10n)) !== 0n;
    const readHistory = (permissions & (1n << 16n)) !== 0n;
    const administrator = (permissions & (1n << 3n)) !== 0n;
    if (viewChannel) ok("bot can view channels");
    else fail("bot lacks View Channels in the guild");
    if (readHistory) ok("bot can read message history");
    else fail("bot lacks Read Message History in the guild");
    if (administrator) warn("bot has Administrator; consider reducing it to View Channels + Read Message History");
  }
}

const guild = await discord(`/guilds/${guildId}`);
if (guild.status === 200) ok(`guild lookup works: ${guild.body.name}`);
else fail(`guild lookup failed (HTTP ${guild.status}); check DISCORD_GUILD_ID and bot membership`);

const roles = await discord(`/guilds/${guildId}/roles`);
if (roles.status !== 200) {
  fail(`could not read guild roles (HTTP ${roles.status})`);
} else {
  for (const [key, label] of [
    ["DISCORD_ADMIN_ROLE_ID", "admin"],
    ["DISCORD_OWNER_ROLE_ID", "owner"],
  ]) {
    const role = roles.body.find((entry) => entry.id === process.env[key]);
    if (role) ok(`${label} role exists: ${role.name} (${role.id})`);
    else fail(`${key} does not match a role in the guild`);
  }
}

const members = await discord(`/guilds/${guildId}/members?limit=1`);
if (members.status === 200) ok("member listing works");
else if (members.status === 403) fail("member listing is forbidden; enable Server Members Intent");
else fail(`member listing failed (HTTP ${members.status})`);

if (failed) {
  console.log("\nResult: FAILED — fix the items marked [FAIL].");
  process.exitCode = 1;
} else {
  console.log("\nResult: PASS — bot, guild, roles and local OAuth redirect are ready.");
}
