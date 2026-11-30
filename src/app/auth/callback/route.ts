import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/auth/next-path";
import {
  checkDiscordGuildMembership,
  isCurrentGuildMembership,
} from "@/lib/discord/membership";
import { saveDiscordMembership } from "@/lib/discord/membership-store";
import { syncDiscordProfile } from "@/lib/discord/profile-sync";
import { resolveDiscordId } from "@/lib/discord/identity";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"), origin);
  const joinPath = new URL("/join-discord", origin);
  joinPath.searchParams.set("next", next);

  if (code) {
    const supabase = await createClient();
    if (supabase) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error && data.user) {
        await syncDiscordProfile(data.user);

        const { data: profile } = await supabase
          .from("profiles")
          .select("discord_id")
          .eq("id", data.user.id)
          .maybeSingle();

        const identityData = data.user.identities?.find(
          (identity) => identity.provider === "discord",
        )?.identity_data;
        const discordId = resolveDiscordId(
          data.user.user_metadata,
          identityData,
          profile?.discord_id,
        );

        if (!discordId) {
          joinPath.searchParams.set("error", "identity");
          return NextResponse.redirect(joinPath);
        }

        const membership = await checkDiscordGuildMembership(discordId);

        if (membership.status === "member") {
          const saved = await saveDiscordMembership(
            data.user.id,
            membership.guildId,
            true,
          );
          if (saved) return NextResponse.redirect(new URL(next, origin));
          joinPath.searchParams.set("error", "save");
          return NextResponse.redirect(joinPath);
        }

        if (membership.status === "not_member") {
          await saveDiscordMembership(data.user.id, membership.guildId, false);
          return NextResponse.redirect(joinPath);
        }

        // Discord was temporarily unreachable or the bot is not configured.
        // Do not revoke access that was already verified; a fresh account can
        // retry from the join screen once Discord is reachable.
        const { data: previous } = await supabase
          .from("discord_memberships")
          .select("guild_id,is_member")
          .eq("user_id", data.user.id)
          .maybeSingle();
        if (isCurrentGuildMembership(previous)) {
          return NextResponse.redirect(new URL(next, origin));
        }

        joinPath.searchParams.set("verify", "unavailable");
        return NextResponse.redirect(joinPath);
      }
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_failed`);
}
