import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { TiltCard } from "@/components/ui/TiltCard";
import { MarkdownView } from "@/components/content/MarkdownView";
import type { AnnouncementRecord } from "@/lib/m8/types";

export function AnnouncementCard({ announcement, canEdit = false }: { announcement: AnnouncementRecord; canEdit?: boolean }) {
  return (
    <TiltCard>
      <Card className="relative">
      {announcement.cover_image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={announcement.cover_image_url} alt={`${announcement.title} cover`} className="announcement-card__cover" loading="lazy" />
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <p className="text-xs uppercase tracking-[0.14em] text-brand">{announcement.category ?? "News"}</p>
          {announcement.pinned ? <Badge tone="accent">Pinned</Badge> : null}
        </div>
        {announcement.status === "published" ? (
          <span className="text-xs text-content-muted">
            {announcement.published_at ? new Date(announcement.published_at).toLocaleDateString() : "Published"}
          </span>
        ) : (
          <Badge tone="neutral">{announcement.status === "draft" ? "Draft" : "Archived"}</Badge>
        )}
      </div>
      <h3 className="mt-3 text-xl font-semibold text-content">
        <Link
          href={`/announcements/${announcement.id}`}
          aria-label={`Read announcement: ${announcement.title}`}
          className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
        >
          {announcement.title}
        </Link>
      </h3>
      <div className="mt-3 line-clamp-4">
        <MarkdownView content={announcement.body} />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-5">
        <span className="inline-flex min-h-11 items-center text-sm font-semibold text-content underline decoration-border underline-offset-4">
          Read announcement →
        </span>
        {canEdit ? (
          <Link href={`/announcements/${announcement.id}/edit`} className="relative z-10 inline-flex min-h-11 items-center text-sm text-content-muted underline decoration-border underline-offset-4 hover:text-content">
            Edit
          </Link>
        ) : null}
      </div>
      </Card>
    </TiltCard>
  );
}
