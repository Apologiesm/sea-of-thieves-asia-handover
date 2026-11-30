import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { InviteAcceptButton } from "@/components/community/InviteAcceptButton";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { requireUser } from "@/lib/m8/auth";
import { getHelperInvitePreview } from "@/lib/community/queries";
import { hashHelperInviteToken, isHelperInviteToken } from "@/lib/community/invites";
import { PERMISSION_LABELS } from "@/lib/community/permissions";

export const metadata: Metadata = {
  title: "Helper invitation",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso)) + " UTC";
}

export default async function HelperInvitePage({ params }: Props) {
  const { token } = await params;
  if (!isHelperInviteToken(token)) notFound();

  const context = await requireUser();
  if (!context) {
    redirect(`/login?next=${encodeURIComponent(`/community/invite/${token}`)}`);
  }

  const preview = await getHelperInvitePreview(context.supabase, hashHelperInviteToken(token));
  if (!preview) notFound();

  return (
    <>
      <PageHeader
        eyebrow="One-time helper invitation"
        title={preview.event_title}
        description="You have been invited to help with this event. Review the access before accepting."
      />
      <Container>
        <div className="max-w-2xl py-12">
          <Card>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={preview.state === "active" ? "accent" : "neutral"}>
                {preview.state === "active" ? "Invitation ready" : preview.state === "accepted" ? "Already used" : preview.state === "revoked" ? "Revoked" : "Expired"}
              </Badge>
              <span className="text-xs text-content-muted">Expires {formatDate(preview.expires_at)}</span>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-content-muted">
              {preview.starts_at ? `Event date: ${formatDate(preview.starts_at)}. ` : ""}
              This link works once. Accepting adds you as a helper for this event only.
            </p>

            <div className="mt-4">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-content-muted">Access being granted</p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {preview.permissions.map((permission) => (
                  <li key={permission} className="rounded-full border border-border bg-surface-raised px-2.5 py-0.5 text-xs text-content-muted">
                    {PERMISSION_LABELS[permission]}
                  </li>
                ))}
              </ul>
            </div>

            {preview.state === "active" ? (
              <div className="mt-6">
                <InviteAcceptButton token={token} eventId={preview.event_id} />
              </div>
            ) : (
              <p className="mt-6 rounded-lg border border-border bg-surface-raised/40 p-4 text-sm text-content-muted">
                {preview.state === "accepted"
                  ? "This one-time invitation has already been used. Ask the event creator for a new link if you still need access."
                  : preview.state === "revoked"
                    ? "The event creator revoked this invitation. Ask them for a new link if you still need access."
                    : "This invitation has expired. Ask the event creator for a new link."}
              </p>
            )}
          </Card>
        </div>
      </Container>
    </>
  );
}
