"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ANNOUNCEMENT_CATEGORIES } from "@/lib/content/site-config";
import { MediaPasteUploader } from "@/components/MediaPasteUploader";
import { fetchJson } from "@/lib/fetch-json";
import type { AnnouncementRecord } from "@/lib/m8/types";

type Values = { title: string; category: string; coverImageUrl: string | null; body: string; pinned: boolean; status: "draft" | "published" | "archived" };
const EMPTY: Values = { title: "", category: ANNOUNCEMENT_CATEGORIES[0], coverImageUrl: null, body: "", pinned: false, status: "draft" };
const field = "mt-1.5 w-full rounded-lg border border-border bg-canvas px-3 py-2.5 text-[15px] text-content";
const label = "block text-[15px] font-medium text-content";

function isHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function AnnouncementForm({ announcement }: { announcement?: AnnouncementRecord }) {
  const router = useRouter();
  const [values, setValues] = useState<Values>(announcement ? {
    title: announcement.title,
    category: announcement.category ?? ANNOUNCEMENT_CATEGORIES[0],
    coverImageUrl: announcement.cover_image_url ?? null,
    body: announcement.body,
    pinned: announcement.pinned,
    status: (["draft", "published", "archived"].includes(announcement.status) ? announcement.status : "draft") as Values["status"],
  } : EMPTY);
  const [coverLink, setCoverLink] = useState(announcement?.cover_image_url ?? "");
  const [coverLinkError, setCoverLinkError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function set<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function applyCoverLink() {
    const trimmed = coverLink.trim();
    if (!trimmed) {
      set("coverImageUrl", null);
      setCoverLinkError(null);
      return;
    }
    if (!isHttpUrl(trimmed)) {
      setCoverLinkError("Enter a full image or GIF link starting with http:// or https://");
      return;
    }
    set("coverImageUrl", trimmed);
    setCoverLinkError(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    const trimmedLink = coverLink.trim();
    if (trimmedLink && !isHttpUrl(trimmedLink)) {
      setCoverLinkError("Enter a full image or GIF link starting with http:// or https://");
      setBusy(false);
      return;
    }
    const coverImageUrl = trimmedLink || null;

    try {
      const result = await fetchJson<{ announcement?: unknown }>(
        announcement ? `/api/announcements/${announcement.id}` : "/api/announcements",
        {
          method: announcement ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...values, coverImageUrl }),
        },
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push("/announcements");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <label><span className={label}>Title</span><input className={field} value={values.title} maxLength={140} onChange={(e) => set("title", e.target.value)} /></label>
      <label><span className={label}>Category</span><select className={field} value={values.category} onChange={(e) => set("category", e.target.value)}>{ANNOUNCEMENT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
      <MediaPasteUploader
        label="Cover image file"
        bucket="covers"
        hint="Paste (Ctrl+V), drag and drop, or pick a cover. JPEG, PNG, WebP or GIF up to 5 MB."
        value={values.coverImageUrl}
        onChange={(url) => {
          set("coverImageUrl", url);
          setCoverLink(url ?? "");
          setCoverLinkError(null);
        }}
      />
      <div className="rounded-lg border border-border/80 bg-surface/40 p-4">
        <label htmlFor="announcement-cover-url" className={label}>Cover image or GIF link</label>
        <p className="mt-1 text-xs leading-relaxed text-content-muted">No file handy? Paste a direct image or GIF URL instead.</p>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <input
            id="announcement-cover-url"
            type="url"
            inputMode="url"
            className={`${field} mt-0 flex-1`}
            placeholder="https://example.com/cover.gif"
            value={coverLink}
            onChange={(e) => {
              setCoverLink(e.target.value);
              setCoverLinkError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyCoverLink();
              }
            }}
          />
          <button type="button" onClick={applyCoverLink} className="min-h-11 shrink-0 rounded-lg border border-border px-4 py-2 text-sm font-medium text-content transition-colors hover:border-brand">
            Use link
          </button>
        </div>
        {coverLinkError ? <p role="alert" className="mt-2 text-xs text-red-300">{coverLinkError}</p> : null}
      </div>
      <label>
        <span className={`${label} announcement-body-label`}>Body (Markdown)</span>
        <textarea className={`${field} announcement-body-field`} rows={14} value={values.body} onChange={(e) => set("body", e.target.value)} />
      </label>
      <label className="flex items-center gap-3"><input type="checkbox" checked={values.pinned} onChange={(e) => set("pinned", e.target.checked)} /><span className={label}>Pin this announcement</span></label>
      <label><span className={label}>Status</span><select className={field} value={values.status} onChange={(e) => set("status", e.target.value as Values["status"])}><option value="draft">draft</option><option value="published">published</option><option value="archived">archived</option></select></label>
      <button type="submit" disabled={busy} className="inline-flex min-h-12 items-center rounded-lg bg-brand px-6 py-3 text-sm font-semibold text-canvas disabled:opacity-60">{busy ? "Saving…" : "Save announcement"}</button>
      {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
    </form>
  );
}
