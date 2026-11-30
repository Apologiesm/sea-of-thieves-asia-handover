import Link from "next/link";
import { occurrenceState, type Occurrence } from "@/lib/official/schedule";
import { formatInTimeZone, timeZoneLabel } from "@/lib/time/zone";
import { getViewerTimeZone } from "@/lib/time/viewer";

const DATE_TIME: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
};

const SHORT_DATE: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "numeric",
  month: "short",
};

const TIME_ONLY: Intl.DateTimeFormatOptions = {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
};

type ScheduleRow = { primary: Occurrence; also: Occurrence[] };
type Variant = "page" | "home";

type Props = {
  occurrences: Occurrence[];
  /** A single clock for the whole request, so every row agrees. */
  now?: Date;
  /** Reuse the page's resolved zone instead of reading the cookie again. */
  timeZone?: string;
  variant?: Variant;
  showEmpty?: boolean;
  checkedLabel?: string | null;
  checkingNow?: boolean;
};

/**
 * One row per event: the current/next window is primary. A second daily
 * window within the next 24 hours (Gold Rush's 17:00 run) is printed too,
 * rather than being silently dropped by the one-row-per-event layout.
 */
function buildScheduleRows(occurrences: Occurrence[], now: Date): ScheduleRow[] {
  const groups = new Map<string, Occurrence[]>();
  for (const occurrence of occurrences) {
    const group = groups.get(occurrence.eventExternalId);
    if (group) group.push(occurrence);
    else groups.set(occurrence.eventExternalId, [occurrence]);
  }

  const rows: ScheduleRow[] = [];
  for (const windows of groups.values()) {
    const open = windows
      .filter((window) => occurrenceState(window, now) !== "completed")
      .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
    if (open.length === 0) continue;

    const liveIndex = open.findIndex((window) => occurrenceState(window, now) === "live");
    const primaryIndex = liveIndex >= 0 ? liveIndex : 0;
    const primary = open[primaryIndex];
    const horizon = new Date(primary.startsAt).getTime() + 86_400_000;
    const also = open
      .slice(primaryIndex + 1)
      .filter((window) => new Date(window.startsAt).getTime() <= horizon)
      .slice(0, 2);

    rows.push({ primary, also });
  }

  return rows.sort((a, b) => {
    const aLive = occurrenceState(a.primary, now) === "live" ? 0 : 1;
    const bLive = occurrenceState(b.primary, now) === "live" ? 0 : 1;
    if (aLive !== bLive) return aLive - bLive;
    return new Date(a.primary.startsAt).getTime() - new Date(b.primary.startsAt).getTime();
  });
}

function stateLabel(state: ReturnType<typeof occurrenceState>) {
  if (state === "live") return "LIVE NOW";
  if (state === "starting_soon") return "STARTS SOON";
  return "UPCOMING";
}

/**
 * The complete official rhythm, not just the single live/next card.
 *
 * Every row prints both edges of the window so a weekly event can never look
 * like it starts without an end. The home variant is the same verified list
 * embedded in the home page rather than a second, divergent design.
 */
export async function OfficialSchedule({
  occurrences,
  now,
  timeZone: providedTimeZone,
  variant = "page",
  showEmpty = false,
  checkedLabel = null,
  checkingNow = false,
}: Props) {
  if (occurrences.length === 0 && !showEmpty) return null;

  const timeZone = providedTimeZone ?? (await getViewerTimeZone());
  const zone = timeZoneLabel(timeZone);
  const current = now ?? new Date();
  const rows = buildScheduleRows(occurrences, current);
  const isHome = variant === "home";

  const panel = (
    <div
      className={
        "paper-panel paper-panel--gallery official-schedule" +
        (isHome ? " official-schedule--home" : "")
      }
    >
      <div className="official-schedule__head">
        <div>
          <p className="paper-eyebrow">THE OFFICIAL RHYTHM</p>
          <h2 id="official-schedule-title">
            {isHome ? "Official live and upcoming" : "Every official event"}
          </h2>
          <p>
            {rows.length > 0
              ? `Every live and upcoming official window. Start and end times follow the Event Hub's UTC schedule and are shown in ${zone}.`
              : "Rare has not published an official event we can verify. Nothing is invented here; this list fills in as soon as the Event Hub publishes a verifiable window."}
          </p>
        </div>
        <span className="official-schedule__zone">{zone}</span>
      </div>

      {rows.length === 0 ? (
        <p className="official-schedule__empty">
          {checkingNow
            ? "Checking the official Event Hub now. This page will refresh when the verified schedule arrives."
            : "No verified official event is stored right now. Open the Event Hub for the original announcement."}
        </p>
      ) : (
        <div className="official-schedule__rows">
          {rows.map(({ primary: event, also }) => {
            const state = occurrenceState(event, current);
            return (
              <article className="official-schedule__row" key={event.eventExternalId + event.startsAt}>
                <div className="official-schedule__identity">
                  <span className={state === "live" ? "official-schedule__state official-schedule__state--live" : "official-schedule__state"}>
                    {stateLabel(state)}
                  </span>
                  <h3>
                    {event.sourceUrl ? (
                      <a href={event.sourceUrl} rel="noreferrer noopener" target="_blank">
                        {event.name}
                      </a>
                    ) : (
                      event.name
                    )}
                  </h3>
                  <p>
                    {event.scheduleNote ||
                      event.category ||
                      (event.recurring ? "Recurring official event" : "Official event")}
                  </p>
                </div>
                <div className="official-schedule__times">
                  <div>
                    <span className="official-schedule__label">Starts</span>
                    <time dateTime={event.startsAt}>{formatInTimeZone(event.startsAt, timeZone, DATE_TIME)}</time>
                  </div>
                  <div>
                    <span className="official-schedule__label">Ends</span>
                    {event.endsAt ? (
                      <time dateTime={event.endsAt}>{formatInTimeZone(event.endsAt, timeZone, DATE_TIME)}</time>
                    ) : (
                      <span className="official-schedule__unknown">Not published</span>
                    )}
                  </div>
                  {also.length > 0 ? (
                    <p className="official-schedule__also">
                      Also{" "}
                      {also.map((window) => (
                        <span key={window.startsAt}>
                          {formatInTimeZone(window.startsAt, timeZone, SHORT_DATE)},{" "}
                          {formatInTimeZone(window.startsAt, timeZone, TIME_ONLY)}
                          {window.endsAt
                            ? "–" + formatInTimeZone(window.endsAt, timeZone, TIME_ONLY)
                            : ""}
                        </span>
                      ))}
                    </p>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="official-schedule__foot">
        <p>
          Official schedule sourced from seaofthieves.com/event-hub. Times update with your selected
          region clock.
          {checkedLabel ? <span className="official-schedule__freshness"> {checkedLabel}.</span> : null}
          {checkingNow ? (
            <span className="official-schedule__freshness"> Checking the Event Hub for changes now.</span>
          ) : null}
        </p>
        {isHome ? (
          <Link className="official-schedule__more" href="/events">
            FULL EVENTS BOARD <span aria-hidden="true">→</span>
          </Link>
        ) : null}
      </div>
    </div>
  );

  if (isHome) return panel;

  return (
    <section className="events-section events-section--schedule" aria-labelledby="official-schedule-title">
      <div className="sot-shell">{panel}</div>
    </section>
  );
}
