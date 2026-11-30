"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BrassButton } from "@/components/ui/brass-button";
import { Card } from "@/components/ui/card";
import { RopeDivider } from "@/components/ui/rope-divider";
import { SealBadge } from "@/components/ui/seal-badge";

type Props = {
  nextPath: string;
  inviteUrl: string;
  initialError?: string | null;
};

export function JoinDiscordPanel({ nextPath, inviteUrl, initialError = null }: Props) {
  const router = useRouter();
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  async function checkMembership() {
    setChecking(true);
    setError(null);

    try {
      const response = await fetch("/api/discord/membership", { method: "POST" });
      const result = (await response.json()) as { member?: boolean; error?: string };

      if (response.ok && result.member) {
        router.replace(nextPath);
        router.refresh();
        return;
      }

      if (response.status === 429) {
        setError(result.error ?? "Too many checks. Wait a few minutes and try again.");
      } else if (response.status === 503) {
        setError(result.error ?? "Discord is not reachable right now. Try again shortly.");
      } else {
        setError(
          result.error ??
            "We still cannot see you in the server. Join first, then wait a moment and check again.",
        );
      }
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <SealBadge tone="brass">One more step</SealBadge>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-content-muted">
            Discord membership
          </p>
        </div>
        <h2 className="mt-5 font-display text-2xl font-semibold text-content">
          Join the Sea of Thieves Asia server
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-content-muted">
          Your Discord sign-in worked. Before your profile and event actions
          unlock, join the community server, then come back and confirm. We check
          only whether you are a member of our server; we do not ask for your
          email or read your messages.
        </p>

        <ol className="mt-6 grid gap-3 text-sm text-content">
          <li className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border text-xs font-semibold">
              1
            </span>
            <span>Join the Discord server with the same Discord account.</span>
          </li>
          <li className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border text-xs font-semibold">
              2
            </span>
            <span>Return here and confirm your membership.</span>
          </li>
          <li className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border text-xs font-semibold">
              3
            </span>
            <span>Your site profile and protected actions unlock.</span>
          </li>
        </ol>

        <RopeDivider className="my-7" />

        <div className="flex flex-wrap items-center gap-3">
          <a
            href={inviteUrl}
            target="_blank"
            rel="noreferrer"
            className="ds-brass-button min-h-12 px-6 py-3"
          >
            Join the Discord server
          </a>
          <BrassButton
            type="button"
            onClick={checkMembership}
            disabled={checking}
            className="min-h-12 px-6 py-3"
          >
            {checking ? "Checking…" : "I joined — check again"}
          </BrassButton>
        </div>

        {error ? (
          <p role="alert" className="mt-5 rounded-lg border border-red-400/40 p-3 text-sm text-red-300">
            {error}
          </p>
        ) : (
          <p className="mt-5 text-xs leading-relaxed text-content-muted">
            Just joined? Discord can take a few seconds to update. If the check
            still fails, wait a moment and try again.
          </p>
        )}
      </Card>
    </div>
  );
}
