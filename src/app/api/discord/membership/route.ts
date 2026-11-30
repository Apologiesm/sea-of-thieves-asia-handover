import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkDiscordGuildMembership } from "@/lib/discord/membership";
import { saveDiscordMembership } from "@/lib/discord/membership-store";
import { resolveDiscordId } from "@/lib/discord/identity";
import { rateLimit } from "@/lib/rate-limit";

export async function POST() {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in with Discord first." }, { status: 401 });
  }

  if (!rateLimit(`discord-membership:${user.id}`, 10, 10 * 60 * 1000).allowed) {
    return NextResponse.json(
      { error: "Too many checks. Wait a few minutes and try again." },
      { status: 429 },
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("discord_id")
    .eq("id", user.id)
    .maybeSingle();

  const identityData = user.identities?.find(
    (identity) => identity.provider === "discord",
  )?.identity_data;
  const discordId = resolveDiscordId(
    user.user_metadata,
    identityData,
    profile?.discord_id,
  );
  if (!discordId) {
    return NextResponse.json(
      { error: "Your Discord identity is missing. Sign out and sign in again." },
      { status: 409 },
    );
  }

  const membership = await checkDiscordGuildMembership(discordId);

  if (membership.status === "unavailable") {
    console.error("discord_membership_check_unavailable", membership.reason);
    return NextResponse.json(
      { error: "We could not reach Discord to check membership. Try again shortly." },
      { status: 503 },
    );
  }

  const saved = await saveDiscordMembership(
    user.id,
    membership.guildId,
    membership.status === "member",
  );
  if (!saved) {
    return NextResponse.json(
      { error: "We could not save your membership check. Try again." },
      { status: 500 },
    );
  }

  return NextResponse.json({
    member: membership.status === "member",
    checkedAt: new Date().toISOString(),
  });
}
