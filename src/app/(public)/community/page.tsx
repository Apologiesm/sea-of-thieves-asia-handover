import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { LocalTime } from "@/components/ui/local-time";
import { requireUser } from "@/lib/m8/auth";
import { listCommunityEvents } from "@/lib/community/queries";
import { PERMISSION_LABELS } from "@/lib/community/permissions";
import { eventStatusLabel, getEventStatus } from "@/lib/time/zone";

export const metadata: Metadata = {
  title: "Community",
  description: "Private event workspace for event creators and their helpers.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function CommunityPage() {
  const context = await requireUser();
  if (!context) redirect(`/login?next=${encodeURIComponent("/community")}`);

  const summaries = await listCommunityEvents(context.supabase, context.user.id);

  return (
    <>
      <PageHeader
        eyebrow="Event workspace"
        title="Community"
        description="Manage the events you created or help with. This page is private to each event's creator and active helpers."
      />
      <Container>
        <div className="py-12">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-content-muted">
              {summaries.length === 0
                ? "No events are assigned to you yet."
                : `${summaries.length} event${summaries.length === 1 ? "" : "s"} you can manage.`}
            </p>
            <div className="flex flex-wrap gap-2">
              <ButtonLink href="/events/new" variant="secondary">Create an event</ButtonLink>
              <ButtonLink href="/events" variant="secondary">Browse events</ButtonLink>
            </div>
          </div>

          {summaries.length === 0 ? (
            <Card className="mt-6">
              <h2 className="text-lg font-semibold text-content">Your workspace is empty</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-content-muted">
                Community is for event creators and the helpers they invite. Create an event to start a workspace,
                or ask an event creator to send you a one-time helper invitation.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <ButtonLink href="/events/new">Create an event</ButtonLink>
                <ButtonLink href="/events" variant="secondary">Find an event</ButtonLink>
              </div>
            </Card>
          ) : (
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              {summaries.map(({ event, access, registeredCount, helperCount }) => (
                <Card key={event.id} className="flex flex-col">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="accent">{eventStatusLabel(getEventStatus(event))}</Badge>
                      {event.review_status !== "approved" ? <Badge>Review {event.review_status}</Badge> : null}
                    </div>
                    <span className="text-xs text-content-muted">
                      {access.is_creator ? "You created this event" : "Helper access"}
                    </span>
                  </div>

                  <h2 className="mt-3 text-xl font-semibold text-content">
                    <Link href={`/community/events/${event.id}`} className="hover:text-brand">{event.title}</Link>
                  </h2>
                  <p className="mt-2 text-sm text-content-muted">
                    <LocalTime iso={event.starts_at} timeZone={event.timezone} />
                  </p>

                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {access.permissions.map((permission) => (
                      <span key={permission} className="rounded-full border border-border bg-surface-raised px-2.5 py-0.5 text-xs text-content-muted">
                        {PERMISSION_LABELS[permission]}
                      </span>
                    ))}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-3 text-xs text-content-muted">
                    {registeredCount !== null ? <span>{registeredCount} registered</span> : null}
                    {helperCount !== null ? <span>{helperCount} active helper{helperCount === 1 ? "" : "s"}</span> : null}
                  </div>

                  <div className="mt-auto flex flex-wrap gap-2 pt-5">
                    <ButtonLink href={`/community/events/${event.id}`}>Open workspace</ButtonLink>
                    {access.is_creator || access.is_staff ? (
                      <Link
                        href={`/events/${event.id}/edit`}
                        className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-4 text-sm font-semibold text-content hover:border-brand"
                      >
                        Edit event
                      </Link>
                    ) : null}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </Container>
    </>
  );
}
