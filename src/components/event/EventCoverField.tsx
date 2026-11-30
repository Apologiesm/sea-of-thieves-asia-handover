"use client";

import { useState } from "react";
import { MediaPasteUploader } from "@/components/MediaPasteUploader";
import { EventCover } from "@/components/event/EventCover";
import { eventCoverError, eventCoverKind } from "@/lib/event/media";

type Props = {
  value: string | null;
  onChange: (url: string | null) => void;
};

function looksUploaded(url: string | null) {
  return Boolean(url && url.includes("/storage/v1/object/public/media/"));
}

export function EventCoverField({ value, onChange }: Props) {
  const [mode, setMode] = useState<"upload" | "link">(() =>
    value && !looksUploaded(value) ? "link" : "upload",
  );
  const kind = eventCoverKind(value);
  const linkError = mode === "link" && value ? eventCoverError(value) : null;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="block text-sm font-medium text-content">Cover media</span>
        <div role="tablist" aria-label="Cover media source" className="flex rounded-lg border border-border p-1">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "upload"}
            onClick={() => setMode("upload")}
            className={`min-h-9 rounded-md px-3 text-xs font-semibold ${mode === "upload" ? "bg-brand text-canvas" : "text-content-muted hover:text-content"}`}
          >
            Upload
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "link"}
            onClick={() => setMode("link")}
            className={`min-h-9 rounded-md px-3 text-xs font-semibold ${mode === "link" ? "bg-brand text-canvas" : "text-content-muted hover:text-content"}`}
          >
            Paste link
          </button>
        </div>
      </div>

      {mode === "upload" ? (
        <MediaPasteUploader
          value={value}
          onChange={onChange}
          label="Event cover image"
          hint="Upload a JPEG, PNG, WebP, or GIF up to 5 MB. To use an MP4/WebM cover, switch to Paste link."
        />
      ) : (
        <div className="grid gap-2">
          <label className="sr-only" htmlFor="event-cover-url">
            Event cover URL
          </label>
          <input
            id="event-cover-url"
            type="url"
            inputMode="url"
            value={value ?? ""}
            placeholder="https://example.com/cover.png, .gif, or .mp4"
            aria-invalid={Boolean(linkError)}
            aria-describedby={linkError ? "event-cover-url-error" : "event-cover-url-hint"}
            onChange={(event) => onChange(event.target.value.trim() || null)}
            className="w-full rounded-lg border border-border bg-canvas px-3 py-2.5 text-sm text-content outline-none focus:border-brand"
          />
          <p id="event-cover-url-hint" className="text-xs leading-relaxed text-content-muted">
            Paste a direct HTTPS link to an image, GIF, or video file. The link is
            stored as-is; the file stays on its host. YouTube, Vimeo, and other
            provider pages are not supported as covers.
          </p>
          {linkError ? (
            <p id="event-cover-url-error" role="alert" className="text-xs text-red-300">
              {linkError}
            </p>
          ) : null}
        </div>
      )}

      {value && kind ? (
        <div className="overflow-hidden rounded-lg border border-border bg-canvas">
          <EventCover
            url={value}
            title="Event cover"
            controls={kind === "video"}
            className="max-h-64 w-full object-cover"
          />
        </div>
      ) : null}
    </div>
  );
}