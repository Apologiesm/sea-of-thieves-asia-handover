import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/layout/page-header";
import { EventStatusControl } from "@/components/event/EventStatusControl";
import { EventPinControl } from "@/components/event/EventPinControl";
import { EventCover } from "@/components/event/EventCover";
import { EventHeadCountdown } from "@/components/event/EventHeadCountdown";
import { EventBoundaryRefresh } from "@/components/system/event-boundary-refresh";
import { RsvpControl } from "@/components/event/RsvpControl";
import { RegistrationControl } from "@/components/event/RegistrationControl";
import { CrewRegistrationPanel } from "@/components/event/CrewRegistrationPanel";
import { PublicEventRoster } from "@/components/event/PublicEventRoster";
import { Reveal } from "@/components/ui/reveal";
import { WoodFrame } from "@/components/ui/wood-frame";
import { isCrewEvent } from "@/lib/event/crew";
import { getEvent, getEventMode, getMyEventCrew, getMyRegistration, getMyRsvp, getPublicEventRoster, getRsvpCounts, isEventRegistrationOpen } from "@/lib/event/queries";
import { eventStatusLabel, getEventStatus } from "@/lib/time/zone";
import { LocalTime } from "@/components/ui/local-time";
import { createClient } from "@/lib/supabase/server";
import { EVENT_TYPES, EVENT_PRIVACY_NOTICE } from "@/lib/content/site-config";

export const metadata: Metadata = { title: "Event detail" };

type Props = { params: Promise<{ id: string }> };

function Row({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode | null | undefined;
}) {
  if (!value) return null;
  return (
    <div className="border-t border-border py-4 first:border-t-0">
      <dt className="text-xs uppercase tracking-[0.14em] text-content-muted">{label}</dt>
      <dd className="mt-1 text-sm text-content">{value}</dd>
    </div>
  );
}

export default async function EventDetailPage({ params }: Props) {
  const { id } = await params;
  const event = await getEvent(id);
  if (!event) notFound();

  const mode = getEventMode(event);
  const isRegistrationMode = mode === "registration";
  const crewEvent = isCrewEvent(event);
  const [counts, myRsvp, myRegistration, myCrew, publicRoster] = await Promise.all([
    isRegistrationMode ? Promise.resolve(null) : getRsvpCounts(id),
    isRegistrationMode ? Promise.resolve(null) : getMyRsvp(id),
    isRegistrationMode ? getMyRegistration(id) : Promise.resolve(null),
    crewEvent ? getMyEventCrew(id) : Promise.resolve([]),
    isRegistrationMode ? getPublicEventRoster(id) : Promise.resolve([]),
  ]);
  const supabase = await createClient();
  let isOwner = false;
  let isOwnerRole = false;
  let isModerator = false;
  let isAdmin = false;
  let signedIn = false;
  let viewerId: string | null = null;
  let myGamertag: string | null = null;
  if (supabase) {
    const { data: { user } } = await supabase.auth.getUser();
    signedIn = Boolean(user);
    viewerId = user?.id ?? null;
    isOwner = Boolean(user && event.created_by === user.id);
    if (user) {
      const [{ data: admin }, { data: ownerRole }, { data: myProfile }] = await Promise.all([
        supabase.rpc("is_admin"),
        supabase.rpc("is_owner_role"),
        supabase.from("profiles").select("sot_gamertag").eq("id", user.id).maybeSingle(),
      ]);
      isAdmin = Boolean(admin);
      isOwnerRole = Boolean(ownerRole);
      isModerator = isAdmin;
      myGamertag = myProfile?.sot_gamertag ?? null;
    }
  }

  const typeLabel = EVENT_TYPES.find((type) => type.value === event.event_type)?.label ?? "Community event";
  const discordUrl = event.discord_event_url?.startsWith("https://discord.com/events/")
    ? event.discord_event_url
    : null;

  const registrationOpen = isRegistrationMode && isEventRegistrationOpen(event);
  const registrationCopy = !signedIn
    ? "Sign in to register for this event."
    : event.review_status === "pending"
      ? "This event is awaiting Staff review and is not yet open for registration."
      : event.review_status === "rejected"
        ? "This submission was not approved. Edit it to resubmit for review."
        : event.status !== "published"
          ? "Registration is not open for this event."
          : registrationOpen
            ? crewEvent
              ? "Crew registration is open. Register a crew, or ask your captain to add you."
              : "Registration is open."
            : "Registration has closed.";
  const participantHeading = crewEvent
    ? "Your crew"
    : isRegistrationMode
      ? "Your registration"
      : "Your RSVP";

  return (
    <>
      <PageHeader eyebrow={typeLabel} title={event.title} description={event.description ?? "No description provided."} />
      <EventBoundaryRefresh timestamps={[event.starts_at, event.ends_at, event.registration_closes_at]} />
      <Container>
        <div className="grid gap-8 py-12 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">
            <Card>
              <EventCover
                url={event.image_url}
                title={event.title}
                controls
                className="mb-5 max-h-[30rem] w-full rounded-lg border border-border object-cover"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="accent">
                    {getEventStatus(event) === "live" ? "LIVE · JOIN NOW" : eventStatusLabel(getEventStatus(event))}
                  </Badge>
                  {event.review_status !== "approved" ? (
                    <Badge>Review {event.review_status}</Badge>
                  ) : null}
                </div>
                <span className="text-xs text-content-muted">Times shown in your selected zone</span>
              </div>
              <div className="mt-5">
                <EventHeadCountdown
                  title={event.title}
                  startsAt={event.starts_at}
                  endsAt={event.ends_at}
                  status={getEventStatus(event)}
                />
              </div>
              <dl className="mt-4">
                <Row
                  label="When"
                  value={<LocalTime iso={event.starts_at} endIso={event.ends_at} timeZone={event.timezone} />}
                />
                <Row label="Region" value={event.region} />
                <Row label="Platform" value={event.platform} />
                <Row label="Location / channel" value={event.location} />
                {isRegistrationMode ? (
                  <Row
                    label="Max attendees"
                    value={event.max_attendees ? String(event.max_attendees) : null}
                  />
                ) : null}
                {crewEvent ? (
                  <Row
                    label="Crew size"
                    value={`${event.crew_main_size ?? 0} main + ${event.crew_substitutes_allowed ? event.crew_max_substitutes : 0} substitutes (maximum ${event.crew_max_total_size ?? (event.crew_main_size ?? 0)} per crew)`}
                  />
                ) : null}
              </dl>
              {mode === "rsvp" && counts ? (
                <div className="mt-6 rounded-lg border border-border bg-surface-raised/50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-content-muted">RSVP summary</p>
                  <p className="mt-2 text-sm text-content">
                    Going {counts.going} · Maybe {counts.maybe} · Can&apos;t go {counts.cant_go}
                  </p>
                </div>
              ) : null}
              <div className="mt-6">
                {discordUrl ? (
                  <a
                    href={discordUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-canvas"
                  >
                    Open Discord event
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    aria-label="Discord event link: Coming soon"
                    className="inline-flex min-h-11 cursor-not-allowed items-center rounded-lg border border-border px-5 py-2.5 text-sm text-content-muted opacity-70"
                  >
                    Discord event link · Coming soon
                  </button>
                )}
              </div>
            </Card>
            {isRegistrationMode ? (
              <Reveal>
                <PublicEventRoster entries={publicRoster} />
              </Reveal>
            ) : null}
          </div>

          <WoodFrame className="min-w-0 self-start lg:col-span-5">
            <Card>
              <h2 className="text-base font-semibold text-content">{participantHeading}</h2>
              <p className="mt-2 text-sm text-content-muted">
                {isRegistrationMode
                  ? registrationCopy
                  : signedIn
                    ? "Choose your response. Only you can change your RSVP."
                    : "Sign in to RSVP."}
              </p>
              <div className="mt-5">
                {crewEvent ? (
                  !signedIn ? (
                    <Link href="/login" className="inline-flex min-h-11 items-center text-sm text-content underline underline-offset-4">
                      Sign in with Discord
                    </Link>
                  ) : (
                    <CrewRegistrationPanel
                      event={event}
                      initialRows={myCrew}
                      currentUserId={viewerId}
                      gamertag={myGamertag}
                      registrationOpen={registrationOpen}
                    />
                  )
                ) : isRegistrationMode ? (
                  !signedIn ? (
                    <Link href="/login" className="inline-flex min-h-11 items-center text-sm text-content underline underline-offset-4">
                      Sign in with Discord
                    </Link>
                  ) : registrationOpen ? (
                    <RegistrationControl eventId={id} eventTitle={event.title} initial={myRegistration} gamertag={myGamertag} />
                  ) : null
                ) : signedIn && event.status === "published" && event.review_status === "approved" ? (
                  <RsvpControl eventId={id} initial={myRsvp} />
                ) : signedIn ? (
                  <p className="text-sm text-content-muted">
                    {event.review_status === "pending"
                      ? "This event is awaiting Staff review and is not yet open for RSVPs."
                      : event.review_status === "rejected"
                        ? "This submission was not approved. Edit it to resubmit for review."
                        : "RSVPs are not open for this event."}
                  </p>
                ) : (
                  <Link href="/login" className="inline-flex min-h-11 items-center text-sm text-content underline underline-offset-4">
                    Sign in with Discord
                  </Link>
                )}
              </div>
            </Card>

            {isOwner || isModerator ? (
              <Card className="mt-6">
                <h2 className="text-base font-semibold text-content">Event management</h2>
                <div className="mt-4 flex flex-wrap gap-3">
                  <Link href={`/events/${id}/edit`} className="inline-flex min-h-11 items-center rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-canvas">
                    Edit event
                  </Link>
                  {isAdmin && event.review_status === "approved" ? <EventStatusControl eventId={id} current={event.status} /> : null}
                </div>
                <EventPinControl
                  eventId={id}
                  isFeatured={Boolean(event.is_featured)}
                  requestStatus={event.pin_request_status ?? "none"}
                  requestedPin={event.pin_requested_pin ?? null}
                  isOwnerRole={isOwnerRole}
                  canRequest={isOwner || isAdmin}
                  published={event.status === "published" && event.review_status === "approved"}
                />
              </Card>
            ) : null}

            <p className="mt-6 text-xs leading-relaxed text-[#cfc0a8]">{EVENT_PRIVACY_NOTICE}</p>
          </WoodFrame>
        </div>
      </Container>
    </>
  );
}
