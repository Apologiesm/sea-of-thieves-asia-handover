import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "./login-form";
import { ownerLoginEnabled } from "@/lib/m8/auth";
import { safeNextPath } from "@/lib/auth/next-path";
import { getSiteUrl } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<{ next?: string | string[] }>;

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const nextPath = safeNextPath(rawNext ?? null, getSiteUrl());

  // A signed-in visitor should never see a second sign-in prompt. The proxy
  // still sends accounts without verified Discord membership to /join-discord.
  const supabase = await createClient();
  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) redirect(nextPath);
  }

  return <LoginForm ownerEnabled={ownerLoginEnabled()} nextPath={nextPath} />;
}
