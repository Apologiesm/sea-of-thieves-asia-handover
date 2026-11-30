import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/layout/page-header";
import { createClient } from "@/lib/supabase/server";
import { toEditableProfile, type Platform, type PlayerProfile } from "@/lib/profile";
import { ProfileSettingsForm } from "@/components/profile/ProfileSettingsForm";

export const metadata: Metadata = {
  title: "Profile and privacy settings",
  description: "Choose your public event identity and keep private details private.",
};

const PROFILE_COLUMNS =
  "id, display_name, avatar_url, sot_gamertag, avatar_roster_visible, created_at, updated_at";
const PRIVATE_COLUMNS =
  "region, preferred_language, platform, twitch_url, youtube_url, stream_links_public";

export default async function SettingsPage() {
  const supabase = await createClient();
  if (!supabase) redirect("/login?error=not_configured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data }, { data: privateProfile }] = await Promise.all([
    supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", user.id).maybeSingle(),
    supabase
      .from("profile_private")
      .select(PRIVATE_COLUMNS)
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  const profile: PlayerProfile | null = data
    ? {
        ...data,
        private: {
          region: privateProfile?.region ?? null,
          preferred_language: privateProfile?.preferred_language ?? null,
          platform: (privateProfile?.platform as Platform | null) ?? null,
          twitch_url: privateProfile?.twitch_url ?? null,
          youtube_url: privateProfile?.youtube_url ?? null,
          stream_links_public: privateProfile?.stream_links_public ?? false,
        },
      }
    : null;

  return (
    <>
      <PageHeader
        eyebrow="Account"
        title="Profile and privacy settings"
        description="Your display name and gamertag identify you on event rosters. Private details stay private, and your avatar is opt-in."
      />
      <Container>
        <div className="py-12">
          <ProfileSettingsForm initial={profile ? toEditableProfile(profile) : undefined} />
          <p className="mt-8 max-w-2xl text-xs leading-relaxed text-content-muted">
            We collect only the profile information you choose to provide, plus
            your Discord user ID and avatar URL for sign-in. We do not request your
            email, read Discord messages, or access server and connection lists.
            See the{" "}
            <a href="/privacy" className="underline underline-offset-4">
              privacy policy
            </a>{" "}
            for retention and deletion details.
          </p>
        </div>
      </Container>
    </>
  );
}
