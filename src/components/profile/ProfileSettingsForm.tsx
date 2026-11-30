"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { BrassButton } from "@/components/ui/brass-button";
import { Card } from "@/components/ui/card";
import { InkInput, inkFieldClass } from "@/components/ui/ink-input";
import { RopeDivider } from "@/components/ui/rope-divider";
import { SealBadge } from "@/components/ui/seal-badge";
import {
  EMPTY_EDITABLE_PROFILE,
  PLATFORMS,
  profileSaveSchema,
  sotGamertagError,
  toEditableProfile,
  type EditableProfile,
  type Platform,
  type PlayerProfile,
} from "@/lib/profile";
import { fetchJson } from "@/lib/fetch-json";

type Props = { initial?: EditableProfile };

const fieldClass = `${inkFieldClass} mt-2 text-sm`;
const labelClass = "block text-sm font-medium text-content";
const helpClass = "mt-1.5 text-xs leading-relaxed text-content-muted";

export function ProfileSettingsForm({ initial }: Props) {
  const router = useRouter();
  const [form, setForm] = useState<EditableProfile>(initial ?? EMPTY_EDITABLE_PROFILE);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);

  const tagError = form.sot_gamertag ? sotGamertagError(form.sot_gamertag) : null;

  function set<K extends keyof EditableProfile>(key: K, value: EditableProfile[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setStatus(null);
    setError(null);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setStatus(null);
    setError(null);

    const parsed = profileSaveSchema.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your profile fields.");
      return;
    }

    setSaving(true);
    try {
      const result = await fetchJson<{ profile?: PlayerProfile | null; warning?: string }>(
        "/api/profile",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          // Send the raw form: parsed.data is already normalized (empty
          // optional fields become null), while the API parses raw strings.
          body: JSON.stringify(form),
        },
      );

      if (!result.ok) {
        setError(result.error);
        return;
      }

      if (result.data.profile) {
        setForm(toEditableProfile(result.data.profile));
      }
      setStatus(
        result.data.warning ??
          "Saved. Your public and private profile choices are up to date.",
      );
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function removeAccount() {
    if (confirmText !== "DELETE") return;
    setDeleting(true);
    setError(null);

    try {
      const result = await fetchJson<{ ok?: boolean }>("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: confirmText }),
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      router.push("/");
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-3">
      <form onSubmit={save} className="grid gap-6 lg:col-span-2" noValidate>
        <Card>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold text-content">Event roster identity</h2>
            <SealBadge tone="brass">Public when registered</SealBadge>
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-content-muted">
            Your display name and Sea of Thieves gamertag appear on the roster of
            events you register for. Your avatar appears only if you opt in.
          </p>
          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className={labelClass}>Display name</span>
              <InkInput
                className="mt-2 text-sm"
                value={form.display_name}
                maxLength={64}
                required
                autoComplete="nickname"
                onChange={(event) => set("display_name", event.target.value)}
              />
              <span className={helpClass}>2–64 characters. Shown publicly on event rosters.</span>
            </label>

            <label className="sm:col-span-2">
              <span className={labelClass}>Sea of Thieves gamertag</span>
              <input
                className={fieldClass}
                value={form.sot_gamertag}
                maxLength={64}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={Boolean(tagError)}
                aria-describedby="gamertag-help"
                onChange={(event) => set("sot_gamertag", event.target.value)}
                placeholder="Your in-game pirate name"
              />
              <span
                id="gamertag-help"
                className={tagError ? "mt-1.5 block text-xs text-red-300" : helpClass}
              >
                {tagError ??
                  "Required before you can register for a solo or crew event. 3–24 characters; shown publicly."}
              </span>
            </label>

            <label className="flex items-start gap-3 rounded-lg border border-border p-4 sm:col-span-2">
              <input
                type="checkbox"
                className="mt-1"
                checked={form.avatar_roster_visible}
                onChange={(event) => set("avatar_roster_visible", event.target.checked)}
              />
              <span>
                <span className="block text-sm font-semibold text-content">
                  Show my Discord avatar on public event rosters
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-content-muted">
                  Off by default. Your gamertag and display name still appear when
                  you register.
                </span>
              </span>
            </label>
          </div>
        </Card>

        <RopeDivider className="lg:col-span-2" />

        <Card>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold text-content">Private details</h2>
            <SealBadge tone="sea">Only you</SealBadge>
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-content-muted">
            These fields are never shown on public event rosters or public
            profiles. They stay visible only to you.
          </p>
          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <label>
              <span className={labelClass}>Country or region</span>
              <input
                className={fieldClass}
                value={form.region}
                maxLength={80}
                placeholder="e.g. Southeast Asia"
                autoComplete="country-name"
                onChange={(event) => set("region", event.target.value)}
              />
            </label>
            <label>
              <span className={labelClass}>Preferred language</span>
              <input
                className={fieldClass}
                value={form.preferred_language}
                maxLength={35}
                placeholder="e.g. English"
                onChange={(event) => set("preferred_language", event.target.value)}
              />
            </label>
            <label className="sm:col-span-2">
              <span className={labelClass}>Platform</span>
              <select
                className={fieldClass}
                value={form.platform}
                onChange={(event) => set("platform", event.target.value as Platform | "")}
              >
                <option value="">Prefer not to say</option>
                {PLATFORMS.map((platform) => (
                  <option key={platform.value} value={platform.value}>
                    {platform.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className={labelClass}>Twitch URL</span>
              <input
                className={fieldClass}
                value={form.twitch_url}
                maxLength={300}
                inputMode="url"
                placeholder="https://www.twitch.tv/yourname"
                onChange={(event) => set("twitch_url", event.target.value)}
              />
            </label>
            <label>
              <span className={labelClass}>YouTube URL</span>
              <input
                className={fieldClass}
                value={form.youtube_url}
                maxLength={300}
                inputMode="url"
                placeholder="https://www.youtube.com/@yourname"
                onChange={(event) => set("youtube_url", event.target.value)}
              />
            </label>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-content-muted">
            Stream links are stored as private contact details. They are not
            published on event rosters in this phase.
          </p>
        </Card>

        <div>
          <BrassButton type="submit" disabled={saving} className="min-h-12 px-6 py-3">
            {saving ? "Saving…" : "Save changes"}
          </BrassButton>
          {status ? <p className="mt-3 text-sm text-content" role="status">{status}</p> : null}
          {error ? (
            <p role="alert" className="mt-3 text-sm text-red-300">
              {error}
            </p>
          ) : null}
        </div>
      </form>

      <div className="space-y-6">
        <Card>
          <SealBadge tone="brass">Privacy</SealBadge>
          <h2 className="mt-4 text-lg font-semibold text-content">
            What other pirates can see
          </h2>
          <ul className="mt-4 space-y-3 text-sm leading-relaxed text-content-muted">
            <li>Event rosters show your display name and gamertag.</li>
            <li>Your avatar is hidden unless you opt in above.</li>
            <li>Email, Discord ID, region, language, platform, and stream links stay private.</li>
            <li>We never request Discord message contents, servers, or email.</li>
          </ul>
        </Card>

        <Card>
          <h2 className="text-lg font-semibold text-content">Delete account</h2>
          <p className="mt-3 text-sm leading-relaxed text-content-muted">
            This permanently removes your profile and signs you out. Type DELETE
            to confirm.
          </p>
          <input
            className={fieldClass}
            value={confirmText}
            onChange={(event) => setConfirmText(event.target.value)}
            placeholder="Type DELETE"
            aria-label="Type DELETE to confirm account deletion"
          />
          <button
            type="button"
            onClick={removeAccount}
            disabled={confirmText !== "DELETE" || deleting}
            className="mt-4 inline-flex min-h-11 items-center justify-center rounded-lg border border-red-400/60 px-4 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/10 disabled:opacity-50"
          >
            {deleting ? "Deleting…" : "Permanently delete my account"}
          </button>
        </Card>
      </div>
    </div>
  );
}
