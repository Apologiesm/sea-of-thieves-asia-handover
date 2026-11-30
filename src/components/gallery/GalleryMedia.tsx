"use client";

import { useState } from "react";
import type { GalleryItem } from "@/lib/m8/types";
import { cleanMediaUrl, galleryEmbedUrl } from "@/lib/gallery/media";

type Props = {
  item: GalleryItem;
  mode?: "card" | "full" | "review";
  className?: string;
  onPlay?: () => void;
};

/**
 * One renderer for uploads, direct files and provider embeds.
 *
 * External links are never fetched on the server. Provider URLs become
 * sandboxed iframes, direct files become native media elements, and anything
 * that fails to load falls back to the original link instead of a blank frame.
 */
export function GalleryMedia({ item, mode = "full", className, onPlay }: Props) {
  const [failed, setFailed] = useState(false);
  const wrapper = className ?? (mode === "card" ? "gallery-tile__media" : "gallery-viewer__media");
  const title = item.caption || item.alt_text || "Community gallery media";
  const sourceUrl = cleanMediaUrl(item.publicUrl);
  const posterUrl = cleanMediaUrl(item.thumbnail_url);
  if (item.source_type === "link" && item.provider !== "direct") {
    const embed = galleryEmbedUrl(item);
    if (embed) {
      if (mode === "card") {
        return (
          <div className={wrapper + " gallery-media__poster"}>
            {item.thumbnail_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.thumbnail_url} alt={item.alt_text ?? ""} loading="lazy" decoding="async" />
            ) : (
              <span className="gallery-media__poster-fallback">
                <span className="gallery-media__play" aria-hidden="true">▶</span>
                <span>{item.provider === "vimeo" ? "Vimeo" : "Streamable"} video</span>
              </span>
            )}
            <span className="gallery-media__play gallery-media__play--overlay" aria-hidden="true">▶</span>
          </div>
        );
      }
      return (
        <div className={wrapper}>
          <iframe
            src={embed}
            title={title}
            loading="lazy"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="gallery-media__frame"
          />
        </div>
      );
    }
  }

  if (item.media_kind === "video" && sourceUrl && !failed) {
    return (
      <div className={wrapper + (mode === "card" ? " gallery-media__video-card" : "")}>
        <video
          src={sourceUrl}
          poster={posterUrl ?? undefined}
          controls={mode !== "card"}
          muted={mode === "card"}
          onPlay={onPlay}
          playsInline
          preload="metadata"
          onError={() => setFailed(true)}
          className={mode === "card" ? "gallery-media__video" : "gallery-media__video gallery-media__video--full"}
        >
          Your browser cannot play this video.
        </video>
        {mode === "card" ? (
          <span className="gallery-media__play gallery-media__play--overlay" aria-hidden="true">▶</span>
        ) : null}
      </div>
    );
  }

  if (item.media_kind === "image" && sourceUrl && !failed) {
    return (
      <div className={wrapper}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={sourceUrl}
          alt={item.alt_text ?? title}
          loading={mode === "card" ? "lazy" : "eager"}
          decoding="async"
          onError={() => setFailed(true)}
          className="gallery-media__image"
        />
      </div>
    );
  }

  return (
    <div className={wrapper + " gallery-media__missing"}>
      <span className="gallery-media__play" aria-hidden="true">▶</span>
      <p>{failed ? (item.media_kind === "video" ? "This video could not play" : "This image could not load") : "Media preview unavailable"}</p>
      {mode === "full" && item.external_url ? (
        <a href={cleanMediaUrl(item.external_url) ?? item.external_url} target="_blank" rel="noreferrer noopener">
          Open the original
        </a>
      ) : null}
    </div>
  );
}
