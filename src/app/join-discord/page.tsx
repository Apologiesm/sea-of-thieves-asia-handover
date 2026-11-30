import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Container } from "@/components/ui/container";
import { JoinDiscordPanel } from "@/components/discord/JoinDiscordPanel";
import { createClient } from "@/lib/supabase/server";
import { isCurrentGuildMembership } from "@/lib/discord/membership";
import { safeNextPath } from "@/lib/auth/next-path";
import { getSiteUrl } from "@/lib/env";
import { SOCIAL_LINKS } from "@/lib/content/site-config";

export const metadata: Metadata = {
  title: "Join the Discord server",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<{
  next?: string | string[];
  verify?: string | string[];
  error?: string | string[];
}>;

const INVITE_URL =
  SOCIAL_LINKS.find((link) => link.key === "discord")?.value ??
  "https://discord.com/invite/dSX5FNy6sB";

function first(value: string | string[] | undefined): string | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

export default async function JoinDiscordPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const nextPath = safeNextPath(first(params.next), getSiteUrl());
  const verify = first(params.verify);
  const error = first(params.error);

  const supabase = await createClient();
  if (!supabase) redirect("/login?error=auth_failed");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    const target = `/join-discord?next=${encodeURIComponent(nextPath)}`;
    redirect(`/login?next=${encodeURIComponent(target)}`);
  }

  const { data: membership } = await supabase
    .from("discord_memberships")
    .select("guild_id,is_member")
    .eq("user_id", user.id)
    .maybeSingle();

  if (isCurrentGuildMembership(membership)) redirect(nextPath);

  const initialError =
    verify === "unavailable"
      ? "Discord membership could not be checked right now. Wait a moment and try again."
      : error === "identity"
        ? "Your Discord identity is missing. Sign out and sign in again."
        : error === "save"
          ? "Your membership was confirmed, but we could not save it. Try again."
          : null;

  return (
    <>
      <PageHeader
        eyebrow="Discord"
        title="Join the crew on Discord"
        description="Your sign-in is confirmed. Join the community server, then verify your membership to unlock your profile and protected event actions."
      />
      <Container className="py-10 sm:py-14">
        <JoinDiscordPanel
          nextPath={nextPath}
          inviteUrl={INVITE_URL}
          initialError={initialError}
        />
      </Container>
    </>
  );
}
