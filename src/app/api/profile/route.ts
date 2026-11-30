import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { profileSaveSchema } from "@/lib/profile";

export const dynamic = "force-dynamic";

const PROFILE_COLUMNS =
  "id, display_name, avatar_url, sot_gamertag, avatar_roster_visible, created_at, updated_at";
const PRIVATE_COLUMNS =
  "region, preferred_language, platform, twitch_url, youtube_url, stream_links_public";

type ProfileRow = Record<string, unknown>;
type PrivateRow = Record<string, unknown> | null;

function profilePayload(profile: ProfileRow, privateProfile: PrivateRow) {
  return {
    ...profile,
    private: {
      region: privateProfile?.region ?? null,
      preferred_language: privateProfile?.preferred_language ?? null,
      platform: privateProfile?.platform ?? null,
      twitch_url: privateProfile?.twitch_url ?? null,
      youtube_url: privateProfile?.youtube_url ?? null,
      stream_links_public: privateProfile?.stream_links_public ?? false,
    },
  };
}

function profileFailure(message: string | undefined, code: string | undefined) {
  const text = message ?? "";
  if (text.includes("Sea of Thieves gamertag")) {
    return NextResponse.json({ error: text }, { status: 409 });
  }
  if (code === "23505" || text.includes("gamertag")) {
    return NextResponse.json(
      { error: "That Sea of Thieves gamertag is already in use. Choose another." },
      { status: 409 },
    );
  }
  if (text.includes("authentication required")) {
    return NextResponse.json({ error: "Sign in to update your profile." }, { status: 401 });
  }
  return NextResponse.json(
    { error: "Your profile could not be saved. Please check the fields and try again." },
    { status: 400 },
  );
}

export async function GET() {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const [{ data: profile, error }, { data: privateProfile, error: privateError }] =
    await Promise.all([
      supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", user.id).maybeSingle(),
      supabase
        .from("profile_private")
        .select(PRIVATE_COLUMNS)
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

  if (error || privateError) {
    return NextResponse.json({ error: "profile_read_failed" }, { status: 500 });
  }
  if (!profile) {
    return NextResponse.json({ error: "profile_not_found" }, { status: 404 });
  }

  return NextResponse.json({ profile: profilePayload(profile as ProfileRow, privateProfile) });
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Profile request was not valid JSON." }, { status: 400 });
  }

  const parsed = profileSaveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Check your profile fields and try again." },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const { error } = await supabase.rpc("save_player_profile", {
    p_display_name: input.display_name,
    p_sot_gamertag: input.sot_gamertag,
    p_avatar_roster_visible: input.avatar_roster_visible,
    p_region: input.region,
    p_preferred_language: input.preferred_language,
    p_platform: input.platform,
    p_twitch_url: input.twitch_url,
    p_youtube_url: input.youtube_url,
  });

  if (error) return profileFailure(error.message, error.code);

  const [{ data: profile, error: profileError }, { data: privateProfile, error: privateError }] =
    await Promise.all([
      supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", user.id).maybeSingle(),
      supabase
        .from("profile_private")
        .select(PRIVATE_COLUMNS)
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

  // The RPC already committed. A readback failure must not be reported as a
  // failed save; return success plus a warning so the client can refresh.
  if (profileError || privateError || !profile) {
    console.error(
      `[profile] Saved profile could not be reloaded for ${user.id}: ${profileError?.message ?? privateError?.message ?? "profile missing"}`,
    );
    return NextResponse.json({
      ok: true,
      profile: null,
      warning: "Your profile was saved. Reload the page if the fields do not update.",
    });
  }

  return NextResponse.json({ profile: profilePayload(profile as ProfileRow, privateProfile) });
}