import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/layout/page-header";
import { createClient } from "@/lib/supabase/server";
import { platformLabel, type Platform, type PlayerProfile } from "@/lib/profile";

export const metadata: Metadata = {
  title: "Pirate profile",
  description: "Your Sea of Thieves Asia identity and private profile details.",
};

const PROFILE_COLUMNS =
  "id, display_name, avatar_url, sot_gamertag, avatar_roster_visible, created_at, updated_at";
const PRIVATE_COLUMNS =
  "region, preferred_language, platform, twitch_url, youtube_url, stream_links_public";

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="border-t border-border py-4 first:border-t-0">
      <dt className="text-xs uppercase tracking-[0.16em] text-content-muted">
        {label}
      </dt>
      <dd className="mt-1 text-sm text-content">{value}</dd>
    </div>
  );
}

export default async function ProfilePage() {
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
        eyebrow="Pirate area"
        title="Your profile"
        description="Your display name and gamertag are your event identity. Private details remain visible only to you."
      />
      <Container>
        <div className="grid gap-8 py-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <Card>
              <div className="flex items-center gap-4">
                {profile?.avatar_url ? (
                  <Image
                    src={profile.avatar_url}
                    alt=""
                    width={64}
                    height={64}
                    unoptimized
                    className="h-16 w-16 rounded-full border border-border object-cover"
                  />
                ) : (
                  <div className="grid h-16 w-16 place-items-center rounded-full border border-border bg-surface-raised text-lg font-bold text-content-muted">
                    {(profile?.display_name ?? "P").slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div>
                  <p className="text-lg font-semibold text-content">
                    {profile?.display_name ?? "Unnamed pirate"}
                  </p>
                  <Badge tone={profile?.sot_gamertag ? "accent" : "neutral"}>
                    {profile?.sot_gamertag ? "Gamertag ready" : "Gamertag needed"}
                  </Badge>
                </div>
              </div>
              <p className="mt-6 text-xs leading-relaxed text-content-muted">
                Your Discord avatar is shown here only to you. It appears on public
                event rosters only if you enable that option.
              </p>
              <div className="mt-6 flex flex-col gap-3">
                <ButtonLink href="/settings">Edit profile and privacy</ButtonLink>
                <Link
                  href="/privacy"
                  className="min-h-11 inline-flex items-center text-sm text-content-muted underline underline-offset-4 hover:text-content"
                >
                  Read the privacy policy
                </Link>
              </div>
            </Card>
          </div>

          <div className="space-y-6 lg:col-span-8">
            <Card>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-lg font-semibold text-content">
                  Public on event rosters
                </h2>
                <Badge tone="accent">EVENT SCOPED</Badge>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-content-muted">
                These fields appear only on rosters for events you register for.
                There is no public member directory.
              </p>
              <dl className="mt-4">
                <Row label="Display name" value={profile?.display_name ?? "Not set"} />
                <Row
                  label="Sea of Thieves gamertag"
                  value={
                    profile?.sot_gamertag ?? (
                      <span>
                        Not set.{" "}
                        <Link href="/settings" className="underline underline-offset-4">
                          Add your gamertag
                        </Link>{" "}
                        before registering.
                      </span>
                    )
                  }
                />
                <Row
                  label="Roster avatar"
                  value={profile?.avatar_roster_visible ? "Visible when you register" : "Private"}
                />
              </dl>
            </Card>

            <Card>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-lg font-semibold text-content">Private details</h2>
                <Badge>ONLY YOU</Badge>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-content-muted">
                These fields are never shown on public event rosters or to other
                members. Staff do not receive direct profile access in this phase.
              </p>
              <dl className="mt-4">
                <Row label="Country or region" value={profile?.private.region ?? "Not set"} />
                <Row
                  label="Preferred language"
                  value={profile?.private.preferred_language ?? "Not set"}
                />
                <Row
                  label="Platform"
                  value={platformLabel(profile?.private.platform ?? null) ?? "Not set"}
                />
                <Row label="Twitch" value={profile?.private.twitch_url ?? "Not set"} />
                <Row label="YouTube" value={profile?.private.youtube_url ?? "Not set"} />
              </dl>
            </Card>
          </div>
        </div>
      </Container>
    </>
  );
}
