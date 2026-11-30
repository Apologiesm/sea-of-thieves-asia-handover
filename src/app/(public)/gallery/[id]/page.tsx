import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReportButton } from "@/components/content/ReportButton";
import { GalleryDeleteButton } from "@/components/content/GalleryDeleteButton";
import { GalleryMedia } from "@/components/gallery/GalleryMedia";
import { PaperDefs } from "@/components/paper/paper-defs";
import { providerLabel } from "@/lib/gallery/media";
import { getGalleryItem } from "@/lib/m8/queries";
import { requireUser } from "@/lib/m8/auth";

export const metadata: Metadata = { title: "Gallery item" };

export default async function GalleryDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = await getGalleryItem(id);
  if (!item) notFound();

  const title = item.caption || "Untitled moment";

  const viewer = await requireUser();
  let canDelete = false;
  if (viewer) {
    const { data: isAdmin } = await viewer.supabase.rpc("is_admin");
    canDelete = Boolean(isAdmin) || item.uploader_id === viewer.user.id;
  }

  return (
    <div className="sot-gallery">
      <PaperDefs />
      <main className="gallery-main">
        <div className="sot-shell gallery-viewer-shell">
          <Link href="/gallery" className="gallery-back-link">
            <span aria-hidden="true">←</span> Back to gallery
          </Link>

          {item.status === "pending" ? (
            <p className="gallery-pending-note">This submission is waiting for Staff review.</p>
          ) : null}

          <article className="gallery-viewer paper-panel paper-panel--gallery">
            <header className="gallery-viewer__head">
              <div>
                <p className="paper-eyebrow">
                  {providerLabel(item.provider)} <span aria-hidden="true">·</span> {item.media_kind}
                </p>
                <h1>{title}</h1>
              </div>
              {item.external_url ? (
                <a href={item.external_url} target="_blank" rel="noreferrer noopener" className="gallery-text-link">
                  Open original <span aria-hidden="true">↗</span>
                </a>
              ) : null}
            </header>

            <GalleryMedia item={item} mode="full" />

            <footer className="gallery-viewer__foot">
              <div>
                <p className="gallery-viewer__alt">{item.alt_text || "No alt text supplied."}</p>
                <p className="gallery-viewer__meta">
                  {item.source_type === "link" ? "Shared link" : "Crew upload"} · Reviewed by the Sea of Thieves Asia crew
                </p>
              </div>
              <div className="gallery-viewer__actions">
                {canDelete ? (
                  <GalleryDeleteButton itemId={id} redirectTo="/gallery" />
                ) : null}
                <ReportButton targetType="gallery_item" targetId={id} />
              </div>
            </footer>
          </article>
        </div>
      </main>
    </div>
  );
}
