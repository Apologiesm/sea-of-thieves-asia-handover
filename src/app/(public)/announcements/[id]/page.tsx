import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/layout/page-header";
import { MarkdownView } from "@/components/content/MarkdownView";
import { ReportButton } from "@/components/content/ReportButton";
import { getAnnouncement } from "@/lib/m8/queries";
import { requireModerator } from "@/lib/m8/auth";

export const metadata: Metadata = { title: "Announcement" };

export default async function AnnouncementDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = await getAnnouncement(id);
  if (!item) notFound();
  const canEdit = Boolean(await requireModerator());

  return (
    <>
      {item.cover_image_url ? (
        <section className="announcement-hero" aria-labelledby="announcement-title">
          <div className="announcement-hero__media">
            {/* Remote covers are arbitrary user-provided URLs, so this intentionally bypasses next/image. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={item.cover_image_url} alt="" className="announcement-hero__image" />
          </div>
          <div className="announcement-hero__wash" aria-hidden="true" />
          <div className="sot-shell announcement-hero__inner">
            <Link href="/announcements" className="announcement-hero__back">All news</Link>
            <p className="sot-eyebrow">{item.category ?? "News"}</p>
            <h1 id="announcement-title">{item.title}</h1>
            <p className="announcement-hero__meta">
              {item.pinned ? "Pinned · " : null}
              {item.status === "published"
                ? "Published"
                : item.status === "draft"
                  ? "Draft"
                  : "Archived"}
              <span aria-hidden="true">·</span>
              {item.published_at
                ? new Date(item.published_at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })
                : item.status === "published"
                  ? "Date not recorded"
                  : item.status === "draft"
                    ? "Not published"
                    : "Archived"}
            </p>
          </div>
        </section>
      ) : (
        <PageHeader eyebrow={item.category ?? "News"} title={item.title} description={item.status === "draft" ? "Draft announcement" : item.pinned ? "Pinned announcement" : "Community announcement"} />
      )}
      <Container>
        <div className="grid gap-8 py-12 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Badge tone="accent">{item.status.replace(/^./, (character) => character.toUpperCase())}</Badge>
                <span className="text-xs text-content-muted">
                  {item.published_at
                    ? new Date(item.published_at).toLocaleString()
                    : item.status === "published"
                      ? "Date not recorded"
                      : item.status === "draft"
                        ? "Not published"
                        : "Archived"}
                </span>
              </div>
              <div className="announcement-detail__copy mt-6"><MarkdownView content={item.body} /></div>
            </Card>
          </div>
          <div className="lg:col-span-4">
            <Card>
              <p className="text-xs uppercase text-content-muted">Published by</p>
              <p className="mt-2 text-sm text-content">{item.author_name ?? "Community team"}</p>
              <div className="mt-6 flex flex-wrap gap-3">
                {canEdit ? <Link href={`/announcements/${id}/edit`} className="announcement-detail__edit min-h-11 rounded-lg px-4 py-2 text-sm font-semibold">Edit</Link> : null}
                <ReportButton targetType="announcement" targetId={id} />
              </div>
            </Card>
          </div>
        </div>
      </Container>
    </>
  );
}
