import { z } from "zod";
import { sanitizeLine, sanitizeParagraph } from "@/lib/crew/validation";
import { registrationClosesByStart } from "@/lib/event/deadline";
import { eventCoverKind, normalizeEventCoverUrl } from "@/lib/event/media";
import { isEventRegion } from "@/lib/content/site-config";

const line = (max: number) =>
  z.preprocess((v) => (typeof v === "string" ? sanitizeLine(v, max) : ""), z.string().max(max));
const requiredLine = (max: number) =>
  z.preprocess((v) => (typeof v === "string" ? sanitizeLine(v, max) : ""), z.string().min(1).max(max));

export const eventSchema = z
  .object({
    title: requiredLine(120),
    description: z.preprocess(
      (v) => (typeof v === "string" ? sanitizeParagraph(v, 800) : ""),
      z.string().max(800),
    ),
    // Must stay in step with EVENT_TYPES in src/lib/content/site-config.ts and
    // with the public.event_type enum. fight_nights and last_ship_standing were
    // added to the enum in migration 0033 but missed here, so choosing them in
    // the form returned invalid_input. The legacy values stay so old rows still
    // validate when an event is edited.
    eventType: z.enum([
      "fight_nights",
      "last_ship_standing",
      "fleet_night",
      "treasure_hunt",
      "stream_night",
      "community_challenge",
      "pvp_tournament",
      "new_captain_orientation",
    ]),
    region: line(80).refine(
      (value) => value === "" || isEventRegion(value),
      "Choose a region from the list.",
    ),
    platform: line(80),
    timezone: z.string().min(1).max(64),
    startsAt: z.string().datetime(),
    endsAt: z.preprocess(
      (v) => (typeof v === "string" && v.length > 0 ? v : null),
      z.string().datetime().nullable(),
    ),
    location: line(120),
    discordEventUrl: z.preprocess(
      (v) => (typeof v === "string" && v.trim().length > 0 ? v.trim() : null),
      z.string().url().nullable(),
    ),
    imageUrl: z.preprocess(
      (v) => (typeof v === "string" && v.trim().length > 0 ? v.trim() : null),
      z
        .string()
        .max(2000, "Cover links must be 2,000 characters or fewer.")
        .refine((value) => eventCoverKind(value) !== null, {
          message:
            "Paste a direct HTTPS image, GIF, MP4, WebM, OGV, or M4V link. Provider pages such as YouTube are not supported here.",
        })
        .nullable(),
    ),
    maxAttendees: z.preprocess(
      (v) => (v === "" || v === null || v === undefined ? null : v),
      z.coerce.number().int().min(1).max(500).nullable(),
    ),
    registrationClosesAt: z.preprocess(
      (v) => (v === "" || v === null || v === undefined ? null : v),
      z.string().datetime().nullable(),
    ),
    registrationFormat: z.enum(["solo", "crew"]).default("solo"),
    crewMainSize: z.preprocess(
      (v) => (v === "" || v === null || v === undefined ? null : v),
      z.coerce.number().int().min(1).max(20).nullable(),
    ),
    crewSubstitutesAllowed: z.boolean().default(false),
    crewMaxSubstitutes: z.preprocess(
      (v) => (v === "" || v === null || v === undefined ? 0 : v),
      z.coerce.number().int().min(0).max(19).default(0),
    ),
    status: z.enum(["draft", "published", "cancelled", "completed"]).optional(),
  })
  .refine((value) => !value.endsAt || new Date(value.endsAt) > new Date(value.startsAt), {
    message: "endsAt must be after startsAt",
    path: ["endsAt"],
  })
  .refine(
    (value) => registrationClosesByStart(value.registrationClosesAt, value.startsAt),
    {
      message: "Registration must close at or before the event starts.",
      path: ["registrationClosesAt"],
    },
  )
  .superRefine((value, ctx) => {
    if (value.registrationFormat !== "crew") return;

    if (!value.registrationClosesAt) {
      ctx.addIssue({
        code: "custom",
        message: "Crew registration requires a registration deadline.",
        path: ["registrationClosesAt"],
      });
    }

    if (value.crewMainSize === null) {
      ctx.addIssue({
        code: "custom",
        message: "Main crew size is required for crew registration.",
        path: ["crewMainSize"],
      });
      return;
    }

    const substitutes = value.crewSubstitutesAllowed ? value.crewMaxSubstitutes : 0;
    if (value.crewSubstitutesAllowed && substitutes < 1) {
      ctx.addIssue({
        code: "custom",
        message: "Allow at least one substitute slot or turn substitutes off.",
        path: ["crewMaxSubstitutes"],
      });
    }

    const total = value.crewMainSize + substitutes;
    if (total > 20) {
      ctx.addIssue({
        code: "custom",
        message: "Main crew plus substitutes cannot exceed 20.",
        path: ["crewMainSize"],
      });
    }

    if (value.maxAttendees !== null && value.maxAttendees < total) {
      ctx.addIssue({
        code: "custom",
        message: "Event capacity must be at least the maximum total crew size.",
        path: ["maxAttendees"],
      });
    }
  });

export type EventInput = z.infer<typeof eventSchema>;

export function toEventRow(input: EventInput, slug?: string) {
  return {
    ...(slug ? { slug } : {}),
    title: input.title,
    description: input.description || null,
    event_type: input.eventType,
    region: input.region || null,
    platform: input.platform || null,
    timezone: input.timezone,
    starts_at: input.startsAt,
    ends_at: input.endsAt,
    location: input.location || null,
    discord_event_url: input.discordEventUrl,
    image_url: normalizeEventCoverUrl(input.imageUrl),
    max_attendees: input.maxAttendees,
    registration_closes_at: input.registrationClosesAt,
    registration_format: input.registrationFormat,
    crew_main_size: input.registrationFormat === "crew" ? input.crewMainSize : null,
    crew_substitutes_allowed:
      input.registrationFormat === "crew" ? input.crewSubstitutesAllowed : false,
    crew_max_substitutes:
      input.registrationFormat === "crew" && input.crewSubstitutesAllowed
        ? input.crewMaxSubstitutes
        : 0,
    status: input.status ?? "draft",
  };
}

export const eventFiltersSchema = z.object({
  type: z.preprocess((v) => (typeof v === "string" ? sanitizeLine(v, 40) : ""), z.string()).default(""),
  region: z
    .preprocess((v) => (typeof v === "string" ? sanitizeLine(v, 80) : ""), z.string())
    .refine((value) => value === "" || isEventRegion(value), "Choose a region from the list.")
    .default(""),
  platform: z.preprocess((v) => (typeof v === "string" ? sanitizeLine(v, 80) : ""), z.string()).default(""),
  date: z.preprocess((v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ""), z.string()).default(""),
  status: z.preprocess((v) => (typeof v === "string" ? sanitizeLine(v, 20) : ""), z.string()).default("published"),
  when: z
    .preprocess(
      (v) => (v === "upcoming" || v === "past" ? v : ""),
      z.enum(["", "upcoming", "past"]),
    )
    .default(""),
});

export const rsvpSchema = z.object({
  status: z.enum(["going", "maybe", "cant_go"]),
});

// The method selects the action; the body still has to name the resulting
// status so a mismatched or extra field cannot be smuggled into the write.
export const eventRegistrationActionSchema = z.object({
  status: z.enum(["registered", "cancelled"]),
}).strict();

export const eventStatusSchema = z.object({
  status: z.enum(["draft", "published", "cancelled", "completed"]),
});
