import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button-link";
import { GalleryGrid } from "@/components/content/GalleryGrid";
import { PaperDefs } from "@/components/paper/paper-defs";
import { listGallery } from "@/lib/m8/queries";
import { requireUser } from "@/lib/m8/auth";

export const metadata: Metadata = {
  title: "Gallery",
  description: "Screenshots, clips and voyages shared by the Sea of Thieves Asia community.",
};

export default async function GalleryPage() {
  const [items, viewer] = await Promise.all([listGallery("approved"), requireUser()]);
  let canDeleteAny = false;
  if (viewer) {
    const { data } = await viewer.supabase.rpc("is_admin");
    canDeleteAny = Boolean(data);
  }
  const canModerate = canDeleteAny;

  return (
    <div className="sot-gallery">
      <PaperDefs />

      <header className="gallery-masthead">
        <div className="gallery-masthead__media">
          <Image
            src="/media/sot-moonlit-shore.png"
            alt="A moonlit beach with palm trees and a ship offshore."
            fill
            priority
            sizes="100vw"
            className="gallery-masthead__image"
          />
        </div>
        <div className="gallery-masthead__wash" aria-hidden="true" />
        <div className="sot-shell gallery-masthead__inner">
          <p className="sot-eyebrow">THE COMMUNITY LOG</p>
          <h1>Gallery</h1>
          <p className="gallery-masthead__copy">
            Screenshots, clips and stories from crews across the Asian seas. Member links are
            checked by a Staff member before they join the collection.
          </p>
          <div className="gallery-masthead__actions">
            {viewer ? (
              <ButtonLink href="/gallery/upload">Share a moment</ButtonLink>
            ) : (
              <ButtonLink href="/login?next=/gallery/upload">Sign in to share</ButtonLink>
            )}
            {canModerate ? (
              <ButtonLink href="/admin/gallery" variant="secondary">Review queue</ButtonLink>
            ) : null}
          </div>
        </div>
      </header>

      <main className="gallery-main">
        <section className="sot-shell gallery-section" aria-labelledby="gallery-collection-title">
          <div className="gallery-section-head">
            <div>
              <p className="sot-eyebrow">APPROVED FOR THE LOG</p>
              <h2 id="gallery-collection-title">The collection</h2>
            </div>
            <p className="gallery-section-head__count">
              {items.length} {items.length === 1 ? "piece" : "pieces"}
            </p>
          </div>

          {items.length === 0 ? (
            <div className="gallery-empty paper-panel paper-panel--tan">
              <p className="paper-eyebrow">THE LOG IS OPEN</p>
              <h2>No media has been approved yet</h2>
              <p>
                Community links are checked by a Staff member before they appear. If you have a moment
                worth sharing, the crew would like to see it.
              </p>
              <ButtonLink href={viewer ? "/gallery/upload" : "/login?next=/gallery/upload"}>
                {viewer ? "Share the first moment" : "Sign in to share"}
              </ButtonLink>
            </div>
          ) : (
            <GalleryGrid
              items={items}
              viewerId={viewer?.user.id ?? null}
              canDeleteAny={canDeleteAny}
            />
          )}

          <aside className="gallery-submit-note paper-panel paper-panel--news">
            <div>
              <p className="paper-eyebrow">HOW IT WORKS</p>
              <h2>Share a link. Staff check it.</h2>
              <p>
                Pirates can submit YouTube, Vimeo, Streamable or direct image and video links.
                Partners, Staff and Guardians can also upload files directly.
              </p>
            </div>
            <div className="gallery-submit-note__steps">
              <span><b>01</b> Paste a media link</span>
              <span><b>02</b> A Staff member reviews it</span>
              <span><b>03</b> It joins the gallery</span>
            </div>
            <Link href={viewer ? "/gallery/upload" : "/login?next=/gallery/upload"} className="gallery-text-link">
              {viewer ? "Share a moment" : "Sign in to share"} <span aria-hidden="true">→</span>
            </Link>
          </aside>
        </section>
      </main>
    </div>
  );
}
