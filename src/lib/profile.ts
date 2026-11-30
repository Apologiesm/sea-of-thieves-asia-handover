import { z } from "zod";

export const PLATFORMS = [
  { value: "xbox", label: "Xbox" },
  { value: "playstation", label: "PlayStation" },
  { value: "pc_steam", label: "PC / Steam" },
  { value: "crossplay", label: "Cross-play" },
  { value: "other", label: "Other" },
] as const;

export type Platform = (typeof PLATFORMS)[number]["value"];
export const PLATFORM_VALUES = new Set<string>(PLATFORMS.map((item) => item.value));

const RESERVED_GAMERTAGS = new Set([
  "pirate",
  "captain",
  "player",
  "test",
  "testing",
  "unknown",
  "none",
  "n/a",
  "na",
  "gamertag",
  "username",
  "yourname",
  "example",
  "sample",
  "placeholder",
  "default",
  "admin",
  "moderator",
  "staff",
  "sea of thieves",
  "sot",
  "123456",
  "abcdef",
  "qwerty",
]);

const GAMERTAG_CHARACTERS = /^[\p{L}\p{N}_ .'’-]+$/u;
const TWITCH_URL = /^https:\/\/(www\.)?twitch\.tv\/[A-Za-z0-9_]{1,25}\/?$/;
const YOUTUBE_URL = /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\/[^\s<>"]+$/;

export function normalizeSotGamertag(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ");
}

/** Return a player-facing validation message, or null when the tag is usable. */
export function sotGamertagError(value: string): string | null {
  const normalized = normalizeSotGamertag(value);
  if (!normalized) return null;

  const length = [...normalized].length;
  if (length < 3 || length > 24) {
    return "Use between 3 and 24 characters for your Sea of Thieves gamertag.";
  }
  if (!GAMERTAG_CHARACTERS.test(normalized)) {
    return "Use only letters, numbers, spaces, underscores, periods, apostrophes, or hyphens.";
  }

  const lower = normalized.toLowerCase();
  if (RESERVED_GAMERTAGS.has(lower)) {
    return "Choose your actual Sea of Thieves gamertag, not a placeholder.";
  }
  if (/^[0-9]+$/.test(lower)) {
    return "A gamertag cannot contain only numbers.";
  }
  if (/^(\p{L}|\p{N})\1{4,}$/u.test(lower)) {
    return "That gamertag is too repetitive. Use your actual gamertag.";
  }

  return null;
}

const displayNameField = z
  .string()
  .transform((value) => value.trim().replace(/\s+/gu, " "))
  .pipe(z.string().min(2, "Display name must be at least 2 characters.").max(64, "Display name must be 64 characters or fewer."));

const blankIfNull = (schema: z.ZodString) =>
  z.preprocess((value) => (value === null ? "" : value), schema);

const gamertagField = blankIfNull(
  z.string().max(64, "Gamertag is too long."),
)
  .transform(normalizeSotGamertag)
  .superRefine((value, ctx) => {
    if (!value) return;
    const message = sotGamertagError(value);
    if (message) ctx.addIssue({ code: "custom", message });
  })
  .transform((value) => value || null);

const optionalText = (max: number, label: string) =>
  blankIfNull(z.string())
    .transform((value) => value.trim())
    .refine((value) => value.length <= max, `${label} must be ${max} characters or fewer.`)
    .transform((value) => value || null);

const platformField = blankIfNull(z.string().trim())
  .refine((value) => value === "" || PLATFORM_VALUES.has(value), "Choose a valid platform.")
  .transform((value) => value || null);

const twitchField = blankIfNull(z.string().trim())
  .refine(
    (value) => value === "" || (value.length <= 300 && TWITCH_URL.test(value)),
    "Enter a valid https://twitch.tv/ URL.",
  )
  .transform((value) => value || null);

const youtubeField = blankIfNull(z.string().trim())
  .refine(
    (value) => value === "" || (value.length <= 300 && YOUTUBE_URL.test(value)),
    "Enter a valid https://youtube.com/ or https://youtu.be/ URL.",
  )
  .transform((value) => value || null);

export const profileSaveSchema = z
  .object({
    display_name: displayNameField,
    sot_gamertag: gamertagField,
    avatar_roster_visible: z.boolean().optional().default(false),
    region: optionalText(80, "Country or region"),
    preferred_language: optionalText(35, "Preferred language"),
    platform: platformField,
    twitch_url: twitchField,
    youtube_url: youtubeField,
  })
  .strict();

export type ProfileSave = z.infer<typeof profileSaveSchema>;

export type ProfilePrivate = {
  region: string | null;
  preferred_language: string | null;
  platform: Platform | null;
  twitch_url: string | null;
  youtube_url: string | null;
  stream_links_public: boolean;
};

export type PlayerProfile = {
  id: string;
  display_name: string;
  avatar_url: string | null;
  sot_gamertag: string | null;
  avatar_roster_visible: boolean;
  created_at: string;
  updated_at: string;
  private: ProfilePrivate;
};

export type EditableProfile = {
  display_name: string;
  sot_gamertag: string;
  avatar_roster_visible: boolean;
  region: string;
  preferred_language: string;
  platform: Platform | "";
  twitch_url: string;
  youtube_url: string;
};

export const EMPTY_EDITABLE_PROFILE: EditableProfile = {
  display_name: "",
  sot_gamertag: "",
  avatar_roster_visible: false,
  region: "",
  preferred_language: "",
  platform: "",
  twitch_url: "",
  youtube_url: "",
};

export function toEditableProfile(profile: PlayerProfile): EditableProfile {
  return {
    display_name: profile.display_name ?? "",
    sot_gamertag: profile.sot_gamertag ?? "",
    avatar_roster_visible: profile.avatar_roster_visible,
    region: profile.private.region ?? "",
    preferred_language: profile.private.preferred_language ?? "",
    platform: profile.private.platform ?? "",
    twitch_url: profile.private.twitch_url ?? "",
    youtube_url: profile.private.youtube_url ?? "",
  };
}

export function platformLabel(value: string | null): string | null {
  return PLATFORMS.find((item) => item.value === value)?.label ?? null;
}
