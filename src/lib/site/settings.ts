import { unstable_cache } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createPublicClient } from "@/lib/supabase/public";

export type FeatureFlags = {
  events: boolean;
  gallery: boolean;
  news: boolean;
  discordEvents: boolean;
};

export type DiscordChannel = {
  key: string;
  label: string;
  url: string;
  id: string;
  limit: number;
};

export type DiscordSettings = {
  enabled: boolean;
  channels: DiscordChannel[];
  /** Outgoing Discord webhook URL used for website -> Discord notifications. */
  outgoingWebhookUrl: string;
};

export type HomeSettings = {
  sectionOrder: string[];
};

export type SiteSettings = {
  features: FeatureFlags;
  discord: DiscordSettings;
  home: HomeSettings;
};

export const DEFAULT_SETTINGS: SiteSettings = {
  features: { events: true, gallery: true, news: true, discordEvents: true },
  discord: {
    enabled: true,
    channels: [],
    outgoingWebhookUrl: "",
  },
  home: {
    sectionOrder: ["live", "news", "discord", "about", "features", "previews", "join"],
  },
};

async function readSiteSettings(
  supabase: SupabaseClient,
  table: "site_settings" | "site_settings_public",
): Promise<SiteSettings> {
  const { data } = await supabase.from(table).select("key,value");
  const values: Record<string, unknown> = {};
  (data ?? []).forEach((row) => {
    values[row.key] = row.value;
  });

  return {
    features: { ...DEFAULT_SETTINGS.features, ...(values.features as Partial<FeatureFlags> ?? {}) },
    discord: { ...DEFAULT_SETTINGS.discord, ...(values.discord as Partial<DiscordSettings> ?? {}) },
    home: { ...DEFAULT_SETTINGS.home, ...(values.home as Partial<HomeSettings> ?? {}) },
  };
}

export const SITE_SETTINGS_CACHE_TAG = "site-settings";

const cachedSiteSettings = unstable_cache(
  async (): Promise<SiteSettings> => {
    const supabase = createPublicClient();
    if (!supabase) return DEFAULT_SETTINGS;
    return readSiteSettings(supabase, "site_settings_public");
  },
  ["site-settings"],
  { revalidate: 60, tags: [SITE_SETTINGS_CACHE_TAG] },
);

export async function getSiteSettings(): Promise<SiteSettings> {
  return cachedSiteSettings();
}

/** Full settings, including the Discord webhook. Guardian pages only. */
export async function getSiteSettingsForOwner(): Promise<SiteSettings> {
  const admin = createAdminClient();
  if (!admin) return DEFAULT_SETTINGS;
  return readSiteSettings(admin, "site_settings");
}
