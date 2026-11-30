import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { EventRosterPanel } from "@/components/community/EventRosterPanel";
import { CrewRosterPanel } from "@/components/community/CrewRosterPanel";
import { HelperManagementPanel } from "@/components/community/HelperManagementPanel";
import { isCrewEvent } from "@/lib/event/crew";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { LocalTime } from "@/components/ui/local-time";
import { requireUser } from "@/lib/m8/auth";
import { getCommunityEventDetail } from "@/lib/community/queries";
import {
  ACTIVE_EVENT_HELPER_PERMISSIONS,
  PERMISSION_LABELS,
  hasPermission,
} from "@/lib/community/permissions";
import { eventStatusLabel, getEventStatus } from "@/lib/time/zone";

export const metadata: Metadata = {
  title: "Event workspace",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-border py-3 first:border-t-0 first:pt-0">
      <dt className="text-xs uppercase tracking-[0.14em] text-content-muted">{label}</dt>
      <dd className="mt-1 text-sm text-content">{children}</dd>
    </div>
  );
}

export default async function CommunityEventPage({ params }: Props) {
  const { id } = await params;
  const context = await requireUser();
  if (!context) redirect(`/login?next=${encodeURIComponent(`/community/events/${id}`)}`);

  const detail = await getCommunityEventDetail(context.supabase, context.user.id, id);
  if (!detail) notFound();

  const { event, access, helpers, invites, roster, crewRoster, participantCount } = detail;
  const canManageHelpers = hasPermission(access, "manage_helpers");
  const canManageRegistrations = hasPermission(access, "manage_registrations");
  const futurePermissions = access.permissions.filter(
    (permission) => !ACTIVE_EVENT_HELPER_PERMISSIONS.includes(permission),
  );
  const canEditEvent = access.is_creator || access.is_staff;
  const publicEventVisible = event.review_status === "approved" && event.status === "published";

  return (
    <>
      <PageHeader
        eyebrow="Community event"
        title={event.title}
        description={event.description ?? "No description provided."}
      />
      <Container>
        <div className="py-12">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link href="/community" className="text-sm font-semibold text-content-muted hover:text-brand">
              ← Back to Community
            </Link>
            <div className="flex flex-wrap gap-2">
              {publicEventVisible ? (
                <Link href={`/events/${event.id}`} className="inline-flex min-h-10 items-center rounded-lg border border-border px-3 text-sm text-content-muted hover:text-content">
                  View public event
                </Link>
              ) : null}
              {canManageRegistrations && event.registration_closes_at ? (
              <>
                <a
                  href={`/api/community/events/${event.id}/export`}
                  className="inline-flex min-h-10 items-center rounded-lg border border-border px-3 text-sm font-semibold text-content hover:border-brand"
                >
                  Download organizer workbook (.xlsx)
                </a>
                <a
                  href={"/api/community/events/" + event.id + "/export?format=csv"}
                  className="inline-flex min-h-10 items-center rounded-lg border border-border px-3 text-sm text-content-muted hover:text-content"
                >
                  Download roster CSV
                </a>
              </>
              ) : null}
              {canEditEvent ? (
                <Link href={`/events/${event.id}/edit`} className="inline-flex min-h-10 items-center rounded-lg border border-border px-3 text-sm font-semibold text-content hover:border-brand">
                  Edit event
                </Link>
              ) : null}
            </div>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <Card>
                <div className="flex flex-wrap gap-2">
                  <Badge tone="accent">{getEventStatus(event) === "live" ? "LIVE" : eventStatusLabel(getEventStatus(event))}</Badge>
                  {event.review_status !== "approved" ? <Badge>Review {event.review_status}</Badge> : null}
                </div>
                <dl className="mt-4">
                  <Row label="Event date"><LocalTime iso={event.starts_at} endIso={event.ends_at} timeZone={event.timezone} showZone /></Row>
                  <Row label="Registration closes">
                    {event.registration_closes_at ? <LocalTime iso={event.registration_closes_at} timeZone={event.timezone} showZone /> : "Registration is not enabled"}
                  </Row>
                  <Row label="Active participants">
                    {participantCount === null ? "Not available" : `${participantCount}${event.max_attendees ? ` / ${event.max_attendees}` : ""}`}
                  </Row>
                  <Row label="Your access">
                    {access.is_creator ? "Event creator" : access.is_staff ? "Staff helper" : "Event helper"}
                  </Row>
                  <Row label="Permissions">
                    <span className="flex flex-wrap gap-1.5">
                      {access.permissions.map((permission) => (
                        <span key={permission} className="rounded-full border border-border bg-surface-raised px-2.5 py-0.5 text-xs text-content-muted">
                          {PERMISSION_LABELS[permission]}
                        </span>
                      ))}
                    </span>
                  </Row>
                </dl>
                {futurePermissions.length > 0 ? (
                  <p className="mt-4 rounded-lg border border-border bg-surface-raised/40 p-3 text-xs leading-relaxed text-content-muted">
                    Some permissions on this event are stored for a later phase. Only registrations, check-in, and helper management have tools today.
                  </p>
                ) : null}
                {access.is_creator ? (
                  <p className="mt-4 text-xs leading-relaxed text-content-muted">
                    You are the event creator. You keep full access, and you cannot review or approve your own event.
                  </p>
                ) : null}
              </Card>
            </div>

            <div className="space-y-6 lg:col-span-8">
              {canManageRegistrations ? (
                isCrewEvent(event) ? (
                  <CrewRosterPanel
                    event={event}
                    initialRoster={crewRoster}
                    currentUserId={context.user.id}
                  />
                ) : (
                  <EventRosterPanel eventId={event.id} initialRoster={roster} />
                )
              ) : (
                <Card>
                  <h2 className="text-lg font-semibold text-content">Registration roster</h2>
                  <p className="mt-2 text-sm text-content-muted">
                    You do not have permission to manage registrations for this event.
                  </p>
                </Card>
              )}

              {canManageHelpers ? (
                <HelperManagementPanel
                  eventId={event.id}
                  currentUserId={context.user.id}
                  initialHelpers={helpers}
                  initialInvites={invites}
                  permissions={access.permissions}
                  isCreator={access.is_creator}
                  isStaff={access.is_staff}
                />
              ) : (
                <Card>
                  <h2 className="text-lg font-semibold text-content">Event helpers</h2>
                  <p className="mt-2 text-sm text-content-muted">
                    You do not have permission to manage helpers for this event.
                  </p>
                </Card>
              )}
            </div>
          </div>
        </div>
      </Container>
    </>
  );
}
