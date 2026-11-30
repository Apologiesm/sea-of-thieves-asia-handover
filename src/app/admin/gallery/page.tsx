import type { Metadata } from "next";
import Link from "next/link";
import { GalleryModeration } from "@/components/content/GalleryModeration";
import { PaperDefs } from "@/components/paper/paper-defs";
import { requireAdmin } from "@/lib/m8/auth";

export const metadata: Metadata = { title: "Gallery moderation" };

export default async function AdminGalleryPage() {
  const context = await requireAdmin();

  if (!context) {
    return (
      <div className="rounded-card border border-border bg-surface p-6">
        <p className="text-sm text-content-muted">Staff access required.</p>
      </div>
    );
  }

  return (
    <div className="sot-gallery admin-gallery">
      <PaperDefs />
      <header className="gallery-form-head admin-gallery__head">
        <p className="sot-eyebrow">REVIEW AREA · GALLERY</p>
        <h1>Review queue</h1>
        <p>
          Preview every link submission and play videos right here before approving. Only Staff
          and Guardians can see this queue.
        </p>
      </header>
      <GalleryModeration viewerId={context.user.id} canDeleteAny />
      <p className="admin-gallery__foot">
        <Link href="/gallery" className="gallery-text-link">View the public gallery <span aria-hidden="true">→</span></Link>
      </p>
    </div>
  );
}
