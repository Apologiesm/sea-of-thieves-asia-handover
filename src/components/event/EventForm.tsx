"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  EVENT_PLATFORMS,
  EVENT_REGIONS,
  EVENT_TYPES,
  isEventRegion,
} from "@/lib/content/site-config";
import { isoToZonedLocal, zonedDateTimeToIso } from "@/lib/event/time";
import { DEFAULT_TIME_ZONE, TIME_ZONE_OPTIONS, getTimeZoneOffsetLabel } from "@/lib/time/zone";
import { EventCoverField } from "@/components/event/EventCoverField";
import { fetchJson } from "@/lib/fetch-json";
import { eventCoverError } from "@/lib/event/media";
import type { EventRecord, EventStatus, EventType } from "@/lib/event/types";

type Values = {
  title: string;
  description: string;
  eventType: EventType;
  region: string;
  platform: string;
  timezone: string;
  startsAt: string;
  endsAt: string;
  location: string;
  discordEventUrl: string;
  registrationClosesAt: string;
  maxAttendees: string;
  registrationFormat: "solo" | "crew";
  crewMainSize: string;
  crewSubstitutesAllowed: boolean;
  crewMaxSubstitutes: string;
  imageUrl: string | null;
  status: EventStatus;
};

const EMPTY: Values = {
  title: "",
  description: "",
  eventType: "fleet_night",
  region: "",
  platform: "",
  timezone: DEFAULT_TIME_ZONE,
  startsAt: "",
  endsAt: "",
  location: "",
  discordEventUrl: "",
  registrationClosesAt: "",
  maxAttendees: "",
  registrationFormat: "solo",
  crewMainSize: "4",
  crewSubstitutesAllowed: false,
  crewMaxSubstitutes: "0",
  imageUrl: null,
  status: "draft",
};

function fromEvent(event: EventRecord): Values {
  return {
    title: event.title,
    description: event.description ?? "",
    eventType: event.event_type ?? "fleet_night",
    region: event.region && isEventRegion(event.region) ? event.region : "",
    platform: event.platform ?? "",
    timezone: event.timezone,
    startsAt: isoToZonedLocal(event.starts_at, event.timezone),
    endsAt: isoToZonedLocal(event.ends_at, event.timezone),
    location: event.location ?? "",
    discordEventUrl: event.discord_event_url ?? "",
    registrationClosesAt: isoToZonedLocal(event.registration_closes_at, event.timezone),
    maxAttendees: event.max_attendees ? String(event.max_attendees) : "",
    registrationFormat: event.registration_format ?? "solo",
    crewMainSize: event.crew_main_size ? String(event.crew_main_size) : "4",
    crewSubstitutesAllowed: event.crew_substitutes_allowed ?? false,
    crewMaxSubstitutes: String(event.crew_max_substitutes ?? 0),
    imageUrl: event.image_url ?? null,
    status: event.status,
  };
}

const fieldClass =
  "mt-1.5 w-full rounded-lg border border-border bg-canvas px-3 py-2.5 text-sm text-content outline-none focus:border-brand";
const labelClass = "block text-sm font-medium text-content";

export function EventForm({ event, isOwner = false }: { event?: EventRecord; isOwner?: boolean }) {
  const router = useRouter();
  const [values, setValues] = useState<Values>(event ? fromEvent(event) : EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const titleError =
    submitted && values.title.trim().length < 2
      ? "Enter an event title of at least 2 characters."
      : null;
  const crewTotal =
    (Number(values.crewMainSize) || 0) +
    (values.crewSubstitutesAllowed ? Number(values.crewMaxSubstitutes) || 0 : 0);

  function set<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setError(null);

    if (values.title.trim().length < 2) {
      setError("Enter an event title of at least 2 characters.");
      return;
    }
    if (!values.startsAt) {
      setError("Choose when the event starts.");
      return;
    }
    const coverError = eventCoverError(values.imageUrl ?? "");
    if (coverError) {
      setError(coverError);
      return;
    }

    const payload = {
      ...values,
      startsAt: zonedDateTimeToIso(values.startsAt, values.timezone),
      endsAt: zonedDateTimeToIso(values.endsAt, values.timezone),
      registrationClosesAt: zonedDateTimeToIso(values.registrationClosesAt, values.timezone),
    };

    setSaving(true);
    try {
      const result = await fetchJson<{ event: EventRecord }>(
        event ? `/api/events/${event.id}` : "/api/events",
        {
          method: event ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );

      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push("/events/manage");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-6" noValidate>
      <p className="rounded-lg border border-brand/30 bg-brand/5 p-4 text-sm leading-relaxed text-content-muted">
        {isOwner
          ? "Guardian events publish immediately. Your submission does not need review."
          : "New community events are submitted for review. A Staff member or Guardian will check the details before the event appears on the public calendar."}
      </p>
      <div className="rounded-card border border-border bg-surface/60 p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-content">Event details</h2>
        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <label className="sm:col-span-2">
            <span className={labelClass}>Title</span>
            <input
              className={fieldClass}
              value={values.title}
              maxLength={120}
              required
              aria-invalid={Boolean(titleError)}
              aria-describedby={titleError ? "event-title-error" : undefined}
              onChange={(e) => set("title", e.target.value)}
            />
            {titleError ? (
              <span id="event-title-error" role="alert" className="mt-1.5 block text-xs text-red-300">
                {titleError}
              </span>
            ) : (
              <span className="mt-1.5 block text-xs text-content-muted">At least 2 characters; 120 maximum.</span>
            )}
          </label>
          <label className="sm:col-span-2">
            <span className={labelClass}>Description</span>
            <textarea className={fieldClass} rows={5} value={values.description} maxLength={800} onChange={(e) => set("description", e.target.value)} />
          </label>
          <div className="sm:col-span-2">
            <EventCoverField
              value={values.imageUrl}
              onChange={(url) => set("imageUrl", url)}
            />
          </div>
          <label>
            <span className={labelClass}>Event type</span>
            <select className={fieldClass} value={values.eventType} onChange={(e) => set("eventType", e.target.value as EventType)}>
              {EVENT_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
            </select>
          </label>
          <label>
            <span className={labelClass}>Region</span>
            <select className={fieldClass} value={values.region} onChange={(e) => set("region", e.target.value)}>
              <option value="">Not specified</option>
              {EVENT_REGIONS.map((option) => <option key={option}>{option}</option>)}
            </select>
          </label>
          <label>
            <span className={labelClass}>Platform</span>
            <select className={fieldClass} value={values.platform} onChange={(e) => set("platform", e.target.value)}>
              <option value="">Not specified</option>
              {EVENT_PLATFORMS.map((option) => <option key={option}>{option}</option>)}
            </select>
          </label>
          <label>
            <span className={labelClass}>Timezone</span>
            <select className={fieldClass} value={values.timezone} onChange={(e) => set("timezone", e.target.value)}>
              {TIME_ZONE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label} ({getTimeZoneOffsetLabel(option.value)})
                </option>
              ))}
            </select>
            <span className="mt-1 block text-[11px] text-content-muted">
              Times below are entered in this zone and saved as UTC.
            </span>
          </label>
          <label>
            <span className={labelClass}>Location / channel</span>
            <input className={fieldClass} value={values.location} maxLength={120} onChange={(e) => set("location", e.target.value)} />
          </label>
          <label>
            <span className={labelClass}>Starts at</span>
            <input type="datetime-local" className={fieldClass} value={values.startsAt} onChange={(e) => set("startsAt", e.target.value)} />
          </label>
          <label>
            <span className={labelClass}>Ends at (optional)</span>
            <input type="datetime-local" className={fieldClass} value={values.endsAt} onChange={(e) => set("endsAt", e.target.value)} />
          </label>
          <label>
            <span className={labelClass}>Registration closes at (optional)</span>
            <input type="datetime-local" className={fieldClass} max={values.startsAt || undefined} value={values.registrationClosesAt} onChange={(e) => set("registrationClosesAt", e.target.value)} />
            <span className="mt-1 block text-[11px] text-content-muted">
              Leave blank for RSVP. Setting a deadline turns on registration and its capacity limit; it must be at or before the start time. Once anyone has registered, the deadline cannot be cleared.
            </span>
          </label>
          <label>
            <span className={labelClass}>Max attendees (registration only, optional)</span>
            <input type="number" min={1} max={500} className={fieldClass} value={values.maxAttendees} onChange={(e) => set("maxAttendees", e.target.value)} />
            <span className="mt-1 block text-[11px] text-content-muted">Only enforced when a registration deadline is set.</span>
          </label>
          <div className="sm:col-span-2 rounded-xl border border-border bg-surface-raised/30 p-4">
            <span className={labelClass}>Participant registration</span>
            <p className="mt-1 text-[11px] leading-relaxed text-content-muted">
              Solo registration lets each attendee register individually. Crew registration lets one captain register a main crew and optional substitutes before the deadline. Event capacity counts every active participant, including substitutes.
            </p>
            <div className="mt-3 flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-sm text-content">
                <input
                  type="radio"
                  name="registration-format"
                  checked={values.registrationFormat === "solo"}
                  onChange={() => set("registrationFormat", "solo")}
                />
                Solo registration
              </label>
              <label className="flex items-center gap-2 text-sm text-content">
                <input
                  type="radio"
                  name="registration-format"
                  checked={values.registrationFormat === "crew"}
                  onChange={() => set("registrationFormat", "crew")}
                />
                Crew registration
              </label>
            </div>
            {values.registrationFormat === "crew" ? (
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <label>
                  <span className={labelClass}>Main crew size</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    className={fieldClass}
                    value={values.crewMainSize}
                    onChange={(e) => set("crewMainSize", e.target.value)}
                  />
                </label>
                <label>
                  <span className={labelClass}>Max substitutes</span>
                  <input
                    type="number"
                    min={0}
                    max={19}
                    className={fieldClass}
                    value={values.crewMaxSubstitutes}
                    disabled={!values.crewSubstitutesAllowed}
                    onChange={(e) => set("crewMaxSubstitutes", e.target.value)}
                  />
                </label>
                <div className="rounded-lg border border-border bg-canvas p-3">
                  <span className="block text-xs text-content-muted">Maximum total crew size</span>
                  <span className="mt-1 block text-xl font-semibold text-content">{crewTotal}</span>
                </div>
                <label className="flex items-center gap-2 text-sm text-content sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={values.crewSubstitutesAllowed}
                    onChange={(e) => {
                      set("crewSubstitutesAllowed", e.target.checked);
                      if (e.target.checked && Number(values.crewMaxSubstitutes) < 1) {
                        set("crewMaxSubstitutes", "1");
                      }
                    }}
                  />
                  Substitutes are allowed
                </label>
                {!values.registrationClosesAt ? (
                  <p className="text-xs leading-relaxed text-amber-200 sm:col-span-3">
                    Set a registration deadline to use crew registration.
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
          <label className="sm:col-span-2">
            <span className={labelClass}>Discord event link (optional)</span>
            <input className={fieldClass} value={values.discordEventUrl} maxLength={2000} placeholder="https://discord.com/events/..." onChange={(e) => set("discordEventUrl", e.target.value)} />
          </label>
        </div>
      </div>

      <div>
        <button type="submit" disabled={saving} className="inline-flex min-h-12 items-center rounded-lg bg-brand px-6 py-3 text-sm font-semibold text-canvas hover:bg-brand-strong disabled:opacity-60">
          {saving ? "Saving…" : isOwner ? (event ? "Save and publish" : "Publish event") : event ? "Submit changes for review" : "Submit event for review"}
        </button>
        {error ? <p role="alert" className="mt-3 text-sm text-red-300">{error}</p> : null}
      </div>
    </form>
  );
}
