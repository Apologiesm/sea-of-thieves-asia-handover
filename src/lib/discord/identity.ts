/** Pure helpers for syncing Discord-supplied profile identity. */

const DISCORD_ID = /^[0-9]{17,20}$/;

export function isDiscordSnowflake(value: unknown): value is string {
  return typeof value === "string" && DISCORD_ID.test(value);
}

export function discordIdFromMetadata(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object") return null;
  const record = metadata as Record<string, unknown>;
  for (const key of ["provider_id", "sub"]) {
    if (isDiscordSnowflake(record[key])) return record[key];
  }
  return null;
}

/**
 * Resolve the Discord account for this signed-in session.
 *
 * The OAuth identity is authoritative. The stored profile id is only a
 * fallback because it can be stale after a member re-links Discord.
 */
export function resolveDiscordId(
  userMetadata: unknown,
  identityData: unknown,
  profileDiscordId: unknown,
): string | null {
  return (
    discordIdFromMetadata(identityData) ??
    discordIdFromMetadata(userMetadata) ??
    (isDiscordSnowflake(profileDiscordId) ? profileDiscordId : null)
  );
}

export function discordDisplayName(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object") return null;
  const record = metadata as Record<string, unknown>;
  for (const key of ["user_name", "full_name", "name"]) {
    const value = record[key];
    if (typeof value !== "string") continue;
    const normalized = value.normalize("NFKC").replace(/\s+/g, " ").trim();
    if (normalized.length >= 2) return normalized.slice(0, 64);
  }
  return null;
}

export function isDefaultDisplayName(value: string | null | undefined): boolean {
  if (!value) return true;
  return /^Pirate [0-9a-f]{4}$/i.test(value.trim());
}

/**
 * Discord CDN avatar URLs only. This prevents provider metadata from putting
 * an arbitrary remote URL into the public avatar field.
 */
export function sanitizeDiscordAvatarUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim() || value.length > 500) return null;

  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    if (url.hostname !== "cdn.discordapp.com" && url.hostname !== "media.discordapp.net") {
      return null;
    }
    if (!url.pathname.startsWith("/avatars/") && !url.pathname.startsWith("/embed/avatars/")) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

export function isDiscordAvatarUrl(value: string | null | undefined): boolean {
  return Boolean(value && sanitizeDiscordAvatarUrl(value));
}
