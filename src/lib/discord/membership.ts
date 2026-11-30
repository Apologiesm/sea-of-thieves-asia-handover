/**
 * Server-side Discord guild membership check.
 *
 * The app keeps the Discord OAuth scope at `identify`. Membership is checked
 * with the community bot's token against one configured guild, so the site
 * never receives the member's full server list.
 */

const DISCORD_API = "https://discord.com/api/v10";
const DISCORD_ID = /^[0-9]{17,20}$/;

export type DiscordMembershipCheck =
  | { status: "member"; guildId: string }
  | { status: "not_member"; guildId: string }
  | { status: "unavailable"; reason: string };

type CheckOptions = {
  guildId?: string;
  botToken?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

export function isDiscordId(value: unknown): value is string {
  return typeof value === "string" && DISCORD_ID.test(value);
}

export type StoredDiscordMembership = {
  guild_id?: string | null;
  is_member?: boolean | null;
};

/**
 * A cached membership row only counts for the guild currently configured.
 * This prevents a stale "true" from another server unlocking the site.
 */
export function isCurrentGuildMembership(
  membership: StoredDiscordMembership | null | undefined,
  configuredGuildId = process.env.DISCORD_GUILD_ID,
): boolean {
  const guildId = (configuredGuildId ?? "").trim();
  return Boolean(
    guildId &&
      membership?.is_member === true &&
      membership.guild_id === guildId,
  );
}

function unavailable(reason: string): DiscordMembershipCheck {
  return { status: "unavailable", reason };
}

async function memberExists(
  guildId: string,
  discordId: string,
  botToken: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<DiscordMembershipCheck> {
  const response = await fetchImpl(
    `${DISCORD_API}/guilds/${guildId}/members/${discordId}`,
    {
      headers: { Authorization: `Bot ${botToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    },
  );

  if (response.status === 200) return { status: "member", guildId };
  if (response.status === 404) {
    // A 404 can mean "not in the guild" or "the bot is not in this guild".
    // Confirm the bot can see the guild before treating the user as absent.
    const guild = await fetchImpl(`${DISCORD_API}/guilds/${guildId}`, {
      headers: { Authorization: `Bot ${botToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (guild.status === 200) return { status: "not_member", guildId };
    if (guild.status === 401 || guild.status === 403) return unavailable("discord_auth");
    if (guild.status === 404) return unavailable("bot_not_in_guild");
    if (guild.status === 429) return unavailable("rate_limited");
    return unavailable(`guild_http_${guild.status}`);
  }
  if (response.status === 401 || response.status === 403) return unavailable("discord_auth");
  if (response.status === 429) return unavailable("rate_limited");
  return unavailable(`member_http_${response.status}`);
}

export async function checkDiscordGuildMembership(
  discordId: string,
  options: CheckOptions = {},
): Promise<DiscordMembershipCheck> {
  const guildId = (options.guildId ?? process.env.DISCORD_GUILD_ID ?? "").trim();
  const botToken = (options.botToken ?? process.env.DISCORD_BOT_TOKEN ?? "").trim();

  if (!guildId || !botToken) return unavailable("not_configured");
  if (!DISCORD_ID.test(guildId)) return unavailable("invalid_guild");
  if (!isDiscordId(discordId)) return unavailable("invalid_discord_id");

  try {
    return await memberExists(
      guildId,
      discordId,
      botToken,
      options.fetchImpl ?? fetch,
      options.timeoutMs ?? 5000,
    );
  } catch {
    return unavailable("network");
  }
}
