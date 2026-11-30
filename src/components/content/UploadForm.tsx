"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  GALLERY_ACCEPTED_TYPES,
  GALLERY_MAX_IMAGE_BYTES,
  GALLERY_MAX_VIDEO_BYTES,
} from "@/lib/content/site-config";
import { parseGalleryLink, providerLabel } from "@/lib/gallery/media";
import { MediaPasteUploader } from "@/components/MediaPasteUploader";

type Mode = "link" | "file";

type Props = {
  canUploadFiles: boolean;
};

export function UploadForm({ canUploadFiles }: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("link");
  const [link, setLink] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [altText, setAltText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const parsedLink = useMemo(() => (link.trim() ? parseGalleryLink(link) : null), [link]);
  const selectedMax = file?.type.startsWith("video/") ? GALLERY_MAX_VIDEO_BYTES : GALLERY_MAX_IMAGE_BYTES;

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function chooseFile(next: File | null) {
    setFile(next);
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return next ? URL.createObjectURL(next) : null;
    });
  }

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setNotice(null);
  }

  async function submitLink(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (!parsedLink || !parsedLink.ok) {
      setError(parsedLink && !parsedLink.ok ? parsedLink.error : "Paste a media link first.");
      return;
    }
    if (!altText.trim()) {
      setError("Add a short description for people using screen readers.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/gallery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ link: link.trim(), caption, altText }),
      });
      const result = (await response.json()) as { approved?: boolean; error?: string };
      if (!response.ok) {
        setError(result.error ?? "That link could not be submitted.");
        return;
      }
      if (result.approved) {
        router.push("/gallery");
        router.refresh();
        return;
      }
      setNotice("Sent to the crew. A Staff member will review it before it appears in the gallery.");
      setLink("");
      setCaption("");
      setAltText("");
    } catch {
      setError("That link could not be submitted. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submitFile(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (!file) {
      setError("Choose an image or video first.");
      return;
    }
    if (!GALLERY_ACCEPTED_TYPES.includes(file.type as (typeof GALLERY_ACCEPTED_TYPES)[number])) {
      setError("Use a JPG, PNG, WebP, MP4 or WebM file.");
      return;
    }
    if (file.size > selectedMax) {
      setError(file.type.startsWith("video/") ? "Video is larger than 50 MB." : "Image is larger than 10 MB.");
      return;
    }
    if (!altText.trim()) {
      setError("Add a short description for people using screen readers.");
      return;
    }

    setBusy(true);
    const body = new FormData();
    body.append("file", file);
    body.append("caption", caption);
    body.append("altText", altText);
    try {
      const response = await fetch("/api/gallery", { method: "POST", body });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(result.error ?? "Upload failed.");
        return;
      }
      router.push("/gallery");
      router.refresh();
    } catch {
      setError("Upload failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="gallery-form paper-panel paper-panel--tan">
      <div className="gallery-form__tabs" role="tablist" aria-label="Gallery submission type">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "link"}
          className={mode === "link" ? "gallery-form__tab gallery-form__tab--active" : "gallery-form__tab"}
          onClick={() => switchMode("link")}
        >
          Share a link
        </button>
        {canUploadFiles ? (
          <button
            type="button"
            role="tab"
            aria-selected={mode === "file"}
            className={mode === "file" ? "gallery-form__tab gallery-form__tab--active" : "gallery-form__tab"}
            onClick={() => switchMode("file")}
          >
            Upload a file
          </button>
        ) : null}
      </div>

      {mode === "link" ? (
        <form onSubmit={submitLink} className="gallery-form__body">
          <div className="gallery-form__intro">
            <p className="paper-eyebrow">FROM THE COMMUNITY</p>
            <h2>Share a moment</h2>
            <p>
              Paste a YouTube, Vimeo or Streamable video, or a direct image or video link.
              Member link submissions are reviewed by a Staff member before they appear.
            </p>
          </div>

          <label className="gallery-field">
            <span>Media link</span>
            <input
              type="url"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              placeholder="https://www.youtube.com/watch?v=… or https://example.com/shot.jpg"
              maxLength={2000}
              required
            />
            <small>Supported: YouTube, Vimeo, Streamable, direct JPG/PNG/WebP/GIF and MP4/WebM.</small>
          </label>

          {link.trim() ? (
            <div className={parsedLink?.ok ? "gallery-link-preview" : "gallery-link-preview gallery-link-preview--error"}>
              {parsedLink?.ok ? (
                <>
                  <div className="gallery-link-preview__thumb">
                    {parsedLink.media.thumbnailUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={parsedLink.media.thumbnailUrl} alt="" loading="lazy" decoding="async" />
                    ) : (
                      <span aria-hidden="true">▶</span>
                    )}
                  </div>
                  <div>
                    <strong>{providerLabel(parsedLink.media.provider)} {parsedLink.media.mediaKind}</strong>
                    <p>This link will render as a real {parsedLink.media.mediaKind === "video" ? "player" : "image"} once approved.</p>
                  </div>
                </>
              ) : (
                <p>{parsedLink?.error ?? "Paste a full media link."}</p>
              )}
            </div>
          ) : null}

          <div className="gallery-form__row">
            <label className="gallery-field">
              <span>Caption <em>optional</em></span>
              <input
                value={caption}
                maxLength={240}
                onChange={(event) => setCaption(event.target.value)}
                placeholder="A short title for this moment"
              />
            </label>
            <label className="gallery-field">
              <span>Alt text <em>required</em></span>
              <input
                value={altText}
                maxLength={250}
                onChange={(event) => setAltText(event.target.value)}
                placeholder="Describe what people will see or hear"
                required
              />
            </label>
          </div>

          {error ? <p role="alert" className="gallery-form__alert">{error}</p> : null}
          {notice ? <p role="status" className="gallery-form__notice">{notice}</p> : null}

          <div className="gallery-form__actions">
            <button type="submit" disabled={busy} className="gallery-button">
              {busy ? "Sending…" : "Send for review"}
            </button>
            <Link href="/gallery" className="gallery-text-link">Back to gallery</Link>
          </div>
        </form>
      ) : (
        <form onSubmit={submitFile} className="gallery-form__body">
          <div className="gallery-form__intro">
            <p className="paper-eyebrow">CREW UPLOAD</p>
            <h2>Add a file directly</h2>
            <p>
              Partners, Staff and Guardians can upload images and videos. Files are published
              immediately and served through private signed links.
            </p>
          </div>

          <MediaPasteUploader
            label="Image or video file"
            hint="Paste (Ctrl+V), drag and drop, or pick a file. Images up to 10 MB, videos up to 50 MB."
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
            value={file?.type.startsWith("image/") ? preview : null}
            onChange={() => chooseFile(null)}
            onFile={(next) => chooseFile(next)}
          />
          {file ? (
            <p className="gallery-form__file">
              Selected: {file.name} · {(file.size / (1024 * 1024)).toFixed(1)} MB
            </p>
          ) : null}

          <div className="gallery-form__row">
            <label className="gallery-field">
              <span>Caption <em>optional</em></span>
              <input
                value={caption}
                maxLength={240}
                onChange={(event) => setCaption(event.target.value)}
                placeholder="A short title for this moment"
              />
            </label>
            <label className="gallery-field">
              <span>Alt text <em>required</em></span>
              <input
                value={altText}
                maxLength={250}
                onChange={(event) => setAltText(event.target.value)}
                placeholder="Describe what people will see"
                required
              />
            </label>
          </div>

          {error ? <p role="alert" className="gallery-form__alert">{error}</p> : null}

          <div className="gallery-form__actions">
            <button type="submit" disabled={busy} className="gallery-button">
              {busy ? "Uploading…" : "Publish to gallery"}
            </button>
            <Link href="/gallery" className="gallery-text-link">Back to gallery</Link>
          </div>
        </form>
      )}
    </div>
  );
}
