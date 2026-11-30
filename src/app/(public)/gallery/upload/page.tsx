import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { UploadForm } from "@/components/content/UploadForm";
import { PaperDefs } from "@/components/paper/paper-defs";
import { requireUser } from "@/lib/m8/auth";

export const metadata: Metadata = { title: "Share to gallery" };

export default async function UploadPage() {
  const viewer = await requireUser();
  if (!viewer) redirect("/login?next=/gallery/upload");
  const { data: moderator } = await viewer.supabase.rpc("is_moderator");
  const canUploadFiles = Boolean(moderator);

  return (
    <div className="sot-gallery">
      <PaperDefs />
      <main className="gallery-main">
        <div className="sot-shell gallery-form-shell">
          <Link href="/gallery" className="gallery-back-link">
            <span aria-hidden="true">←</span> Back to gallery
          </Link>
          <header className="gallery-form-head">
            <p className="sot-eyebrow">ADD TO THE LOG</p>
            <h1>Share a moment</h1>
            <p>
              A good capture, a clean clip, a story worth keeping. Member links are reviewed by a
              Staff member before they appear in the collection.
            </p>
          </header>
          <UploadForm canUploadFiles={canUploadFiles} />
        </div>
      </main>
    </div>
  );
}
