"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Container } from "@/components/ui/container";
import { PaperDefs } from "@/components/paper/paper-defs";
import { createClient } from "@/lib/supabase/client";
import { ownerSignIn } from "./actions";

export function LoginForm({ ownerEnabled, nextPath }: { ownerEnabled: boolean; nextPath: string }) {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [ownerState, ownerAction, ownerPending] = useActionState(ownerSignIn, { error: null });
  const [ownerOpen, setOwnerOpen] = useState(false);

  async function signIn() {
    setLoading(true);
    setError(null);
    const supabase = createClient();
    if (!supabase) {
      setError("Authentication is not configured yet.");
      setLoading(false);
      return;
    }

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? window.location.origin;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "discord",
      options: {
        redirectTo: `${siteUrl}/auth/callback?next=${encodeURIComponent(nextPath)}`,
        // Supabase already requests the minimum identity scopes. We do not
        // request guilds, connections, email, or message contents.
        scopes: "identify",
      },
    });

    if (error) {
      setError(error.message);
      setLoading(false);
    }
  }

  return (
    <Container>
      <PaperDefs />
      <div className="login-stage">
        <div className="login-shell">
          <div className="login-shell__paper">
            <Image
              src="/brand/logo-asia.png"
              alt="Sea of Thieves Asia"
              width={644}
              height={456}
              priority
              sizes="168px"
              className="login-logo"
            />
            <div className="login-card">
            <p className="login-card__eyebrow">SEA OF THIEVES ASIA</p>
            <h1 className="login-card__title">Sign in with Discord</h1>
            <p className="mt-4 text-sm leading-relaxed text-content-muted">
              We use Discord only to verify your identity. After sign-in,
              we ask you to join the community server. We check only whether
              you are a member of our server; we never read your messages,
              your other servers, or your friends list.
            </p>
            <button
              type="button"
              onClick={signIn}
              disabled={loading}
              aria-busy={loading}
              className="login-submit mt-8 inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-lg bg-brand px-6 py-3 text-sm font-semibold text-canvas disabled:cursor-wait disabled:opacity-80"
            >
              {loading ? (
                <span className="login-submit__spinner" aria-hidden="true" />
              ) : (
                <svg className="login-submit__icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="currentColor" d="M19.7 5.3a18.7 18.7 0 0 0-4.6-1.4l-.6 1.2a17.2 17.2 0 0 0-5 0l-.6-1.2a18.7 18.7 0 0 0-4.6 1.4C1.4 9.6.6 13.8 1 18a18.8 18.8 0 0 0 5.7 2.9l1.2-1.9-1.9-.9.5-.4a13.4 13.4 0 0 0 11 0l.5.4-1.9.9 1.2 1.9A18.8 18.8 0 0 0 23 18c.5-4.9-.8-9.1-3.3-12.7ZM8.7 15.7c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Zm6.6 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Z" />
                </svg>
              )}
              {loading ? "Connecting…" : "Continue with Discord"}
              {!loading ? <span className="login-submit__arrow" aria-hidden="true">→</span> : null}
            </button>
            {error ? (
              <p role="alert" className="mt-4 text-sm text-red-300">
                {error}
              </p>
            ) : null}
            <p className="mt-6 text-xs leading-relaxed text-content-muted">
              By continuing you agree to the collection of the minimum profile
              data described in the{" "}
              <Link href="/privacy" className="underline underline-offset-4">
                privacy policy
              </Link>
              .
            </p>

            {ownerEnabled ? (
              <details
                open={ownerOpen}
                onToggle={(event) => setOwnerOpen(event.currentTarget.open)}
                className="mt-8 border-t border-border pt-6"
              >
                <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-[0.18em] text-content-muted hover:text-brand">
                  Guardian access
                </summary>
                <form action={ownerAction} onSubmit={() => setOwnerOpen(true)} className="mt-4">
                  <label htmlFor="owner-password" className="block text-xs font-medium text-content-muted">
                    Guardian passphrase
                  </label>
                  <input
                    id="owner-password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    className="mt-2 min-h-12 w-full rounded-lg border border-border bg-canvas px-4 py-3 text-sm text-content outline-none focus:border-brand focus:ring-2 focus:ring-brand/30"
                  />
                  <button
                    type="submit"
                    disabled={ownerPending}
                    className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-border bg-surface px-6 py-2.5 text-sm font-semibold text-content hover:border-brand disabled:opacity-60"
                  >
                    {ownerPending ? "Checking…" : "Enter Guardian dashboard"}
                  </button>
                  {ownerState.error ? (
                    <p role="alert" className="mt-3 text-sm text-red-300">
                      {ownerState.error}
                    </p>
                  ) : null}
                  <p className="mt-3 text-[11px] leading-relaxed text-content-muted">
                    Use the maintainer passphrase configured for this site, not
                    your Discord or account password. The Guardian session uses
                    the same permissions and audit trail as Discord staff sign-in.
                  </p>
                </form>
              </details>
            ) : null}
            </div>
          </div>
        </div>
      </div>
    </Container>
  );
}
