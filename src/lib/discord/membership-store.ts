import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** Service-role write. The browser can only read its own row. */
export async function saveDiscordMembership(
  userId: string,
  guildId: string,
  isMember: boolean,
): Promise<boolean> {
  const admin = createAdminClient();
  if (!admin) return false;

  const { error } = await admin.from("discord_memberships").upsert(
    {
      user_id: userId,
      guild_id: guildId,
      is_member: isMember,
      checked_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );

  if (error) {
    console.error("discord_membership_save_failed", error.message);
    return false;
  }
  return true;
}
