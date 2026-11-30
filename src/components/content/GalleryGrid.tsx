"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { GalleryItem } from "@/lib/m8/types";
import { providerLabel } from "@/lib/gallery/media";
import { GalleryMedia } from "@/components/gallery/GalleryMedia";
import { GalleryDeleteButton } from "@/components/content/GalleryDeleteButton";

type Filter = "all" | "image" | "video";

function itemTitle(item: GalleryItem) {
  return item.caption || item.alt_text || "Untitled moment";
}

function providerTag(item: GalleryItem) {
  if (item.source_type === "upload") return "Uploaded";
  return providerLabel(item.provider);
}

type GalleryGridProps = {
  items: GalleryItem[];
  viewerId?: string | null;
  canDeleteAny?: boolean;
};

export function GalleryGrid({ items, viewerId = null, canDeleteAny = false }: GalleryGridProps) {
  const [active, setActive] = useState<GalleryItem | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const closeRef = useRef<HTMLButtonElement>(null);

  const visible = useMemo(
    () => items.filter((item) => filter === "all" || item.media_kind === filter),
    [items, filter],
  );
  const imageCount = items.filter((item) => item.media_kind === "image").length;
  const videoCount = items.length - imageCount;
  const canDelete = (item: GalleryItem) =>
    Boolean(viewerId && (canDeleteAny || item.uploader_id === viewerId));

  useEffect(() => {
    if (!active) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActive(null);
    };
    document.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [active]);

  if (items.length === 0) return null;

  return (
    <>
      <div className="gallery-toolbar">
        <div className="gallery-filters" role="group" aria-label="Filter gallery">
          {([
            ["all", `All ${items.length}`],
            ["image", `Images ${imageCount}`],
            ["video", `Videos ${videoCount}`],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              className={filter === value ? "gallery-filter gallery-filter--active" : "gallery-filter"}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="gallery-toolbar__note">Reviewed by the crew before publishing</p>
      </div>

      {visible.length === 0 ? (
        <div className="gallery-empty paper-panel paper-panel--tan">
          <p className="paper-eyebrow">NOTHING IN THIS CATCH</p>
          <h2>No {filter === "image" ? "images" : "videos"} yet</h2>
          <p>Try another filter, or share the first one from the gallery submission page.</p>
        </div>
      ) : (
        <div className="gallery-grid">
          {visible.map((item, index) => (
            <article className={`gallery-tile paper-panel ${["paper-panel--teal", "paper-panel--slate", "paper-panel--tan"][index % 3]}`} key={item.id}>
              <button
                type="button"
                className="gallery-tile__open"
                onClick={() => setActive(item)}
                aria-label={`Open ${itemTitle(item)} in the gallery viewer`}
              >
                <GalleryMedia key={item.id} item={item} mode="card" />
                <span className="gallery-tile__badge">
                  {item.media_kind === "video" ? "Video" : "Image"}
                  <span aria-hidden="true"> · </span>
                  {providerTag(item)}
                </span>
              </button>
              <div className="gallery-tile__body">
                <h3>{item.caption || "Untitled moment"}</h3>
                <p>{item.alt_text || "Community media from the Sea of Thieves Asia gallery."}</p>
                <div className="gallery-tile__foot">
                  <span>{item.media_kind === "video" ? "Video" : "Image"}</span>
                  <div className="gallery-tile__links">
                    <Link href={`/gallery/${item.id}`}>Details <span aria-hidden="true">→</span></Link>
                    {canDelete(item) ? (
                      <GalleryDeleteButton itemId={item.id} compact />
                    ) : null}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {active ? (
        <div
          className="gallery-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Gallery viewer"
          onClick={() => setActive(null)}
        >
          <div className="gallery-modal__frame" onClick={(event) => event.stopPropagation()}>
            <div className="gallery-modal__sheet paper-panel paper-panel--news">
              <div className="gallery-modal__head">
                <div>
                  <p className="paper-eyebrow">{providerTag(active)} · {active.media_kind}</p>
                  <h2>{itemTitle(active)}</h2>
                </div>
                <button
                  ref={closeRef}
                  type="button"
                  className="gallery-modal__close"
                  onClick={() => setActive(null)}
                >
                  Close <span aria-hidden="true">×</span>
                </button>
              </div>
              <GalleryMedia key={active.id} item={active} mode="full" />
              <div className="gallery-modal__foot">
                <p>{active.alt_text || "No alt text supplied."}</p>
                <div className="gallery-modal__actions">
                  {active.external_url ? (
                    <a href={active.external_url} target="_blank" rel="noreferrer noopener">
                      Open original <span aria-hidden="true">↗</span>
                    </a>
                  ) : null}
                  <Link href={`/gallery/${active.id}`}>Item page <span aria-hidden="true">→</span></Link>
                  {canDelete(active) ? (
                    <GalleryDeleteButton
                      itemId={active.id}
                      compact
                      onDeleted={() => setActive(null)}
                    />
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
