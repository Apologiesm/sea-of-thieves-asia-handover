import { NextResponse } from "next/server";
import { requireAdmin, requireUser, logAudit } from "@/lib/m8/auth";
import { galleryModerationSchema } from "@/lib/m8/validation";
import { cleanupGalleryImage } from "@/lib/storage/cleanup";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const context = await requireAdmin();
  if (!context) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { supabase, user } = context;

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid_json" }, { status: 400 }); }
  const parsed = galleryModerationSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "invalid_input" }, { status: 400 });

  const { data, error } = await supabase.from("gallery_items").update({
    status: parsed.data.status,
    moderated_by: user.id,
    moderated_at: new Date().toISOString(),
  }).eq("id", id).select("*").single();

  if (error) {
    return NextResponse.json(
      { error: "That review decision could not be saved. Try again." },
      { status: 400 },
    );
  }
  // The row is already updated; a supplementary audit failure must not turn a
  // successful moderation decision into a misleading error for the reviewer.
  await logAudit(supabase, "gallery_" + parsed.data.status, "gallery_item", id, {}, { durable: true });
  return NextResponse.json({ item: data });
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  const context = await requireUser();
  if (!context) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { supabase, user } = context;

  const { data: item } = await supabase
    .from("gallery_items")
    .select("uploader_id,storage_path")
    .eq("id", id)
    .maybeSingle();
  if (!item) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (item.uploader_id !== user.id && !isAdmin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  // Delete the row first. If this fails, the media object is still valid and
  // the row still points at it; the reverse order can leave a live broken row.
  const { error } = await supabase.from("gallery_items").delete().eq("id", id);
  if (error) return NextResponse.json({ error: "Gallery item could not be deleted. Try again." }, { status: 400 });

  const warning = await cleanupGalleryImage(item.storage_path);
  return NextResponse.json({ ok: true, ...(warning ? { warning } : {}) });
}
