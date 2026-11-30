import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/button-link";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/content/empty-state";
import { AnnouncementCard } from "@/components/content/AnnouncementCard";
import { OfficialUpdates } from "@/components/official/OfficialUpdates";
import { DiscordAnnouncements } from "@/components/discord/DiscordAnnouncements";
import { listAnnouncements } from "@/lib/m8/queries";
import { requireModerator } from "@/lib/m8/auth";

export const metadata: Metadata = { title: "Announcements" };

export default async function AnnouncementsPage() {
  const moderator = await requireModerator();
  const canEdit = Boolean(moderator);
  const items = await listAnnouncements(canEdit);
  const drafts = canEdit
    ? items
        .filter((item) => item.status === "draft")
        .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    : [];
  const published = items.filter((item) => item.status === "published");

  return (
    <>
      <PageHeader eyebrow="News" title="Announcements" description="Community announcements first, followed by the latest official Sea of Thieves news." />
      <Container>
        <div className="py-10 sm:py-14">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm text-content-muted">
              {published.length} published {published.length === 1 ? "announcement" : "announcements"}
              {drafts.length > 0 ? ` · ${drafts.length} draft${drafts.length === 1 ? "" : "s"}` : ""}
            </p>
            {canEdit ? <ButtonLink href="/announcements/new">Write announcement</ButtonLink> : null}
          </div>

          {drafts.length > 0 ? (
            <section aria-labelledby="draft-announcements-title" className="mb-10">
              <div className="mb-4">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">Not public</p>
                <h2 id="draft-announcements-title" className="mt-1 text-xl font-semibold text-content">Drafts</h2>
              </div>
              <div className="grid gap-5">
                {drafts.map((item) => <AnnouncementCard key={item.id} announcement={item} canEdit={canEdit} />)}
              </div>
            </section>
          ) : null}

          <section aria-labelledby="published-announcements-title">
            <div className="mb-4">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">Public</p>
              <h2 id="published-announcements-title" className="mt-1 text-xl font-semibold text-content">Published</h2>
            </div>
            {published.length === 0 ? (
              <EmptyState
                title={drafts.length > 0 ? "No published announcements yet" : "No announcements yet"}
                description={drafts.length > 0 ? "Drafts stay private until they are published." : "News will appear here when the community team publishes it."}
              />
            ) : (
              <div className="grid gap-5">
                {published.map((item) => <AnnouncementCard key={item.id} announcement={item} canEdit={canEdit} />)}
              </div>
            )}
          </section>
        </div>
      </Container>
      <OfficialUpdates limit={6} />
      <DiscordAnnouncements />
    </>
  );
}
