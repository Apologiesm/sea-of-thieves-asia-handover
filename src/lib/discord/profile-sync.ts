import "server-only";
import type { User } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  discordDisplayName,
  discordIdFromMetadata,
  isDefaultDisplayName,
  isDiscordAvatarUrl,
  sanitizeDiscordAvatarUrl,
} from "./identity";

/**
 * Keep the site profile aligned with the Discord profile after sign-in.
 *
 * Display names are only replaced while they are still the generated
 * "Pirate xxxx" default. A member who chose a display name keeps it. The
 * Discord avatar is always the source for the avatar URL; whether it is shown
 * on public rosters remains controlled by avatar_roster_visible.
 */
export async function syncDiscordProfile(user: User): Promise<void> {
  const admin = createAdminClient();
  if (!admin) return;

  const identityData = user.identities?.find(
    (identity) => identity.provider === "discord",
  )?.identity_data;
  const metadata = { ...(user.user_metadata ?? {}), ...(identityData ?? {}) };
  const displayName = discordDisplayName(metadata);
  const avatarUrl = sanitizeDiscordAvatarUrl(
    metadata.avatar_url ?? metadata.picture ?? null,
  );
  const discordId = discordIdFromMetadata(metadata);

  const { data: profile, error } = await admin
    .from("profiles")
    .select("display_name,avatar_url,discord_id")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    console.error("discord_profile_sync_read_failed", error.message);
    return;
  }
  if (!profile) return;

  const updates: Record<string, string | null> = {};
  if (displayName && isDefaultDisplayName(profile.display_name)) {
    updates.display_name = displayName;
  }
  if (
    avatarUrl &&
    profile.avatar_url !== avatarUrl &&
    (!profile.avatar_url || isDiscordAvatarUrl(profile.avatar_url))
  ) {
    updates.avatar_url = avatarUrl;
  }
  // The current OAuth identity is authoritative. A stored id can be stale
  // after a member re-links Discord, and checking a stale id makes a real
  // member look absent from the server.
  if (discordId && profile.discord_id !== discordId) {
    updates.discord_id = discordId;
  }

  if (Object.keys(updates).length === 0) return;

  const { error: updateError } = await admin
    .from("profiles")
    .update(updates)
    .eq("id", user.id);

  if (updateError) {
    console.error("discord_profile_sync_update_failed", updateError.message);
  }
}
