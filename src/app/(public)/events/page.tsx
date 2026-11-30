import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button-link";
import { EventCard } from "@/components/event/EventCard";
import { EventCalendar } from "@/components/event/EventCalendar";
import { LiveEventBoard } from "@/components/event/LiveEventBoard";
import { EventFilters } from "@/components/event/EventFilters";
import { NextOfficialEvent } from "@/components/official/next-official-event";
import { OfficialSchedule } from "@/components/official/official-schedule";
import { PaperDefs } from "@/components/paper/paper-defs";
import { EventBoundaryRefresh } from "@/components/system/event-boundary-refresh";
import { listEvents } from "@/lib/event/queries";
import { getOfficialOverview } from "@/lib/official/event-queries";
import { getLiveSnapshot } from "@/lib/live/queries";
import { eventFiltersSchema } from "@/lib/event/validation";
import { EVENT_PRIVACY_NOTICE } from "@/lib/content/site-config";
import { requireUser } from "@/lib/m8/auth";

export const metadata: Metadata = { title: "Events", description: "Community events and voyages." };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function currentMonth() {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default async function EventsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const filters = eventFiltersSchema.safeParse({
    type: one(params.type),
    region: one(params.region),
    platform: one(params.platform),
    date: one(params.date),
    status: one(params.status) || "published",
    when: one(params.when) === "all" ? "" : one(params.when) || "upcoming",
  });
  const values = filters.success ? filters.data : eventFiltersSchema.parse({});
  const [events, officialOverview, liveSnapshot, userContext] = await Promise.all([
    listEvents(values),
    getOfficialOverview(),
    getLiveSnapshot(),
    requireUser(),
  ]);
  const officialView = officialOverview.view;
  const officialSchedule = officialOverview.occurrences;
  const view = one(params.view) === "calendar" ? "calendar" : "list";
  const month = /^\d{4}-\d{2}$/.test(one(params.month)) ? one(params.month) : currentMonth();
  const boundaries = [
    ...officialSchedule.flatMap((occurrence) => [occurrence.startsAt, occurrence.endsAt]),
    ...liveSnapshot.activeEvents.flatMap((event) => [event.starts_at, event.ends_at]),
    ...liveSnapshot.scheduled.flatMap((event) => [event.starts_at, event.ends_at]),
    ...liveSnapshot.partnerEvents.flatMap((event) => [event.starts_at, event.ends_at]),
    ...events.flatMap((event) => [event.starts_at, event.ends_at]),
  ];

  const canManage = Boolean(userContext);
  let isAdmin = false;
  if (userContext) {
    const { data } = await userContext.supabase.rpc("is_admin");
    isAdmin = Boolean(data);
  }

  const query = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value) query.set(key, String(value));
  });
  // "All" is a real URL state even though it means "no time filter".
  if (values.when === "") query.set("when", "all");

  // The time toggle keeps every other filter intact and resets the view.
  function listQuery(when: "upcoming" | "past" | "all") {
    const next = new URLSearchParams(query);
    next.set("when", when);
    return next.toString();
  }

  function whenToggle(current: string, target: string) {
    const active = target === "all" ? current !== "upcoming" && current !== "past" : current === target;
    return active ? "view-toggle view-toggle--active" : "view-toggle";
  }

  return (
    <div className="sot-events">
      <PaperDefs />
      <EventBoundaryRefresh timestamps={boundaries} />
      <header className="events-masthead">
        <div className="sot-shell">
          <p className="sot-eyebrow">SEA OF THIEVES ASIA · EVENTS</p>
          <div className="events-masthead__row">
            <div className="events-masthead__copy">
              <h1>Events</h1>
              <p>Official live windows, upcoming drops and community voyages — all on one board.</p>
            </div>
            {canManage ? (
              <div className="events-masthead__actions">
                <ButtonLink href="/events/new">Create event</ButtonLink>
                {isAdmin ? <ButtonLink href="/admin/events" variant="secondary">Review submissions</ButtonLink> : null}
                {userContext && !isAdmin ? <ButtonLink href="/events/manage" variant="secondary">My submissions</ButtonLink> : null}
                {isAdmin ? <ButtonLink href="/events/manage" variant="secondary">Manage events</ButtonLink> : null}
              </div>
            ) : null}
          </div>
          <div className="events-rule" aria-hidden="true"><span /><i /><span /></div>
        </div>
      </header>

      <main className="events-main">
        <section className="events-section events-section--official" aria-label="Official event">
          <div className="sot-shell">
            <NextOfficialEvent view={officialView} />
          </div>
        </section>

        <section className="events-section events-section--board" aria-labelledby="live-event-board-title">
          <div className="sot-shell">
            <LiveEventBoard official={officialView} community={liveSnapshot} limit={5} />
          </div>
        </section>

        <OfficialSchedule
          occurrences={officialSchedule}
          now={new Date(liveSnapshot.now)}
          checkedLabel={officialView.checkedLabel}
          checkingNow={officialView.checkingNow}
        />

        <section className="events-section events-section--community" aria-labelledby="community-events-title">
          <div className="sot-shell">
            <div className="events-section-head">
              <div>
                <p className="sot-eyebrow">COMMUNITY CALENDAR</p>
                <h2 id="community-events-title">Upcoming voyages</h2>
              </div>
              <div className="events-view-switch">
                <Link href={`/events?${query.toString()}`} className={view === "list" ? "view-toggle view-toggle--active" : "view-toggle"}>
                  List
                </Link>
                <Link href={`/events?${query.toString()}&view=calendar&month=${month}`} className={view === "calendar" ? "view-toggle view-toggle--active" : "view-toggle"}>
                  Calendar
                </Link>
              </div>
            </div>

            <div className="events-toolbar">
              <p>{events.length} published {events.length === 1 ? "event" : "events"}</p>
              <div className="events-when">
                <Link href={`/events?${listQuery("upcoming")}`} className={whenToggle(values.when, "upcoming")}>Upcoming</Link>
                <Link href={`/events?${listQuery("past")}`} className={whenToggle(values.when, "past")}>Past</Link>
                <Link href={`/events?${listQuery("all")}`} className={whenToggle(values.when, "all")}>All</Link>
              </div>
            </div>


            <EventFilters filters={values} variant="paper" />

            <div className="events-results">
              {view === "calendar" ? (
                <div className="paper-panel paper-panel--news events-calendar-paper">
                  <EventCalendar events={events} month={month} />
                  {events.length === 0 ? (
                    <p className="events-calendar-empty">
                      No published events match these filters in this month.
                    </p>
                  ) : null}
                </div>
              ) : events.length === 0 ? (
                <div className="paper-panel paper-panel--news events-empty">
                  <p className="paper-eyebrow">QUIET WATERS</p>
                  <h2>{values.when === "past" ? "No past voyages recorded" : "No events scheduled yet"}</h2>
                  <p>
                    {values.when === "past"
                      ? "Once hosted voyages finish they are kept here so the community can see what ran."
                      : "Nothing is on the calendar right now. Organizers publish voyages here, and every listing shows its own regional time."}
                  </p>
                </div>
              ) : (
                <div className="events-grid">
                  {events.map((event) => <EventCard key={event.id} event={event} />)}
                </div>
              )}
            </div>

            <div className="paper-panel paper-panel--tan events-privacy">
              <h2>Privacy notice</h2>
              <p>{EVENT_PRIVACY_NOTICE}</p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
