import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { requireOwner } from "@/lib/m8/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_SETTINGS, getSiteSettingsForOwner, type SiteSettings } from "@/lib/site/settings";
import { ControlPanel, type DeleteItem, type OfficialUpdateItem } from "@/components/admin/ControlPanel";

export const metadata: Metadata = { title: "Guardian control" };

type Row = Record<string, unknown>;

type DeleteSource = {
  table: string;
  type: string;
  label: string;
  keyColumn: string;
  select: string;
  title: (row: Row) => string;
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function shorten(value: string, max = 140): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

const SOURCES: DeleteSource[] = [
  {
    table: "announcements",
    type: "announcement",
    label: "Announcements",
    keyColumn: "id",
    select: "id,title",
    title: (row) => text(row.title) || "Untitled announcement",
  },
  {
    table: "events",
    type: "event",
    label: "Events",
    keyColumn: "id",
    select: "id,title",
    title: (row) => text(row.title) || "Untitled event",
  },
  {
    table: "gallery_items",
    type: "gallery_item",
    label: "Gallery items",
    keyColumn: "id",
    select: "id,caption,alt_text",
    title: (row) => text(row.caption) || text(row.alt_text) || "Untitled gallery item",
  },
  {
    table: "reports",
    type: "report",
    label: "Reports",
    keyColumn: "id",
    select: "id,reason,target_type,target_id",
    title: (row) => {
      const reason = text(row.reason) || "No reason recorded";
      const targetType = text(row.target_type) || "unknown";
      const targetId = text(row.target_id) || "unknown";
      return `${shorten(reason, 80)} — target ${targetType}/${targetId}`;
    },
  },
  {
    table: "discord_announcements",
    type: "discord_announcement",
    label: "Discord announcements",
    keyColumn: "external_id",
    select: "external_id,author_name,content",
    title: (row) =>
      shorten(text(row.content) || text(row.author_name) || "Untitled Discord announcement", 120),
  },
];

export default async function ControlPage() {
  const owner = await requireOwner();
  const settings: SiteSettings = owner ? await getSiteSettingsForOwner() : DEFAULT_SETTINGS;
  const items: DeleteItem[] = [];
  const loadErrors: string[] = [];
  let officialUpdates: OfficialUpdateItem[] = [];

  if (owner) {
    const admin = createAdminClient();
    if (!admin) {
      console.error("[admin/control] Service-role client is not configured");
      loadErrors.push("Content sources");
    } else {
      for (const source of SOURCES) {
        const { data, error } = await admin
          .from(source.table)
          .select(source.select)
          .limit(20);

        if (error) {
          console.error(`[admin/control] ${source.label} query failed:`, error);
          if (!loadErrors.includes(source.label)) loadErrors.push(source.label);
          continue;
        }

        (data ?? []).forEach((row) => {
          const typed = row as unknown as Row;
          const id = text(typed[source.keyColumn]);
          if (!id) {
            console.error(`[admin/control] ${source.label} returned a row without ${source.keyColumn}`);
            if (!loadErrors.includes(source.label)) loadErrors.push(source.label);
            return;
          }
          items.push({
            id,
            title: source.title(typed) || source.label,
            type: source.type,
          });
        });
      }

      const { data: updates, error: updatesError } = await admin
        .from("official_updates")
        .select("external_id,title,url,featured,hidden")
        .order("published_at", { ascending: false, nullsFirst: false })
        .limit(15);

      if (updatesError) {
        console.error("[admin/control] Official updates query failed:", updatesError);
        loadErrors.push("Official Sea of Thieves news");
      } else {
        officialUpdates = updates ?? [];
      }
    }
  }

  return (
    <>
      <PageHeader eyebrow="Guardian control" title="Master control" description="Guardian-only switches, Discord feed settings and deletion across the whole site." />
      <Container>
        <div className="py-10 sm:py-14">
          {!owner ? (
            <Card><p className="text-sm text-content-muted">Guardian access required.</p></Card>
          ) : (
            <ControlPanel
              initial={settings}
              items={items}
              officialUpdates={officialUpdates}
              loadErrors={loadErrors}
            />
          )}
        </div>
      </Container>
    </>
  );
}
