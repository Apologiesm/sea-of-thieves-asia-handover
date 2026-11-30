import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOwner, logAudit } from "@/lib/m8/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanupEventImage, cleanupGalleryImage } from "@/lib/storage/cleanup";

export const dynamic = "force-dynamic";

const TABLES = {
  announcement: { table: "announcements", keyColumn: "id", storage: "none" },
  event: { table: "events", keyColumn: "id", storage: "event" },
  gallery_item: { table: "gallery_items", keyColumn: "id", storage: "gallery" },
  report: { table: "reports", keyColumn: "id", storage: "none" },
  comment: { table: "comments", keyColumn: "id", storage: "none" },
  discord_announcement: { table: "discord_announcements", keyColumn: "external_id", storage: "none" },
  discord_event: { table: "discord_events", keyColumn: "external_id", storage: "none" },
} as const;

type DeleteType = keyof typeof TABLES;

const schema = z.object({
  type: z.enum(Object.keys(TABLES) as [DeleteType, ...DeleteType[]]),
  id: z.string().min(1).max(100),
});

export async function POST(request: Request) {
  const context = await requireOwner();
  if (!context) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_input" }, { status: 400 });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "admin_not_configured" }, { status: 503 });

  const target = TABLES[parsed.data.type];
  let storagePath: string | null = null;
  let imageUrl: string | null = null;

  if (parsed.data.type === "announcement") {
    const { data: announcement, error: lookupError } = await admin
      .from("announcements")
      .select("id,author_id")
      .eq("id", parsed.data.id)
      .maybeSingle();
    if (lookupError) return NextResponse.json({ error: lookupError.message }, { status: 400 });
    if (!announcement) return NextResponse.json({ error: "announcement_not_found" }, { status: 404 });
    if (announcement.author_id !== context.user.id) {
      return NextResponse.json({ error: "only_own_announcements_can_be_deleted" }, { status: 403 });
    }
  }

  // Capture the exact Storage reference before the row is deleted. A failed
  // lookup aborts the delete instead of silently orphaning the object.
  if (target.storage === "gallery") {
    const { data: item, error: lookupError } = await admin
      .from(target.table)
      .select("id,storage_path")
      .eq(target.keyColumn, parsed.data.id)
      .maybeSingle();
    if (lookupError) return NextResponse.json({ error: lookupError.message }, { status: 400 });
    if (!item) return NextResponse.json({ error: "not_found" }, { status: 404 });
    storagePath = typeof item.storage_path === "string" ? item.storage_path : null;
  }

  if (target.storage === "event") {
    const { data: item, error: lookupError } = await admin
      .from(target.table)
      .select("id,image_url")
      .eq(target.keyColumn, parsed.data.id)
      .maybeSingle();
    if (lookupError) return NextResponse.json({ error: lookupError.message }, { status: 400 });
    if (!item) return NextResponse.json({ error: "not_found" }, { status: 404 });
    imageUrl = typeof item.image_url === "string" ? item.image_url : null;
  }

  const { error } = await admin.from(target.table).delete().eq(target.keyColumn, parsed.data.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  let warning: string | null = null;
  if (target.storage === "gallery") warning = await cleanupGalleryImage(storagePath);
  if (target.storage === "event") warning = await cleanupEventImage(imageUrl);

  await logAudit(context.supabase, "master_delete", parsed.data.type, parsed.data.id, {
    table: target.table,
  });
  return NextResponse.json({ ok: true, ...(warning ? { warning } : {}) });
}
