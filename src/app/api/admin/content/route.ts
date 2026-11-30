import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireOwner, logAudit } from "@/lib/m8/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { CONTENT_TYPES, allowedColumns, type ContentType } from "@/lib/admin/content";
import { cleanupEventImages, cleanupGalleryImages } from "@/lib/storage/cleanup";

export const dynamic = "force-dynamic";

/**
 * Master content API — owner only.
 *
 * GET    /api/admin/content?type=events            list every row (any status)
 * GET    /api/admin/content?type=events&id=<id>    single row
 * PATCH  /api/admin/content {type,id,patch}         edit any allowed column
 * POST   /api/admin/content {type,ids,patch}        bulk edit
 * DELETE /api/admin/content?type=events&id=<id>     permanent delete
 * POST   /api/admin/content {type,ids,action:"delete"} bulk delete
 *
 * Authorization is enforced server-side through requireOwner(). The write
 * itself uses the service-role client so the master override cannot be blocked
 * by a narrower owner-scoped RLS policy; RLS remains defence in depth.
 *
 * `id` in the request is the type's key value. That is a UUID for most types
 * and external_id for official_updates.
 */

const typeSchema = z.enum([
  "events",
  "announcements",
  "gallery_items",
  "comments",
  "official_updates",
]);

type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>;
type StorageCapture = {
  galleryPaths: string[];
  eventImageUrls: string[];
  foundKeys: string[];
};

function specFor(type: ContentType) {
  return CONTENT_TYPES[type];
}

const patchSchema = z.record(z.string(), z.unknown());

const bulkSchema = z.object({
  type: typeSchema,
  ids: z.array(z.string().min(1).max(100)).min(1).max(100),
  action: z.enum(["delete"]).optional(),
  patch: patchSchema.optional(),
});

function sanitizePatch(type: ContentType, raw: Record<string, unknown>) {
  const spec = specFor(type);
  const columns = new Set(allowedColumns(spec));
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!columns.has(key)) continue;
    if (key === "tags" && typeof value === "string") {
      patch[key] = value
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 12);
      continue;
    }
    patch[key] = value;
  }
  return patch;
}

/**
 * Read the exact Storage references before any row is deleted. A failed read
 * aborts the delete, so a Master delete cannot lose the reference and leave a
 * permanent orphan behind.
 */
async function captureStorageRefs(
  admin: AdminClient,
  type: ContentType,
  ids: string[],
): Promise<{ refs: StorageCapture } | { error: string }> {
  const empty: StorageCapture = { galleryPaths: [], eventImageUrls: [], foundKeys: [] };
  if (type !== "gallery_items" && type !== "events") return { refs: empty };

  const spec = specFor(type);
  const columns =
    type === "gallery_items"
      ? `${spec.keyColumn},storage_path`
      : `${spec.keyColumn},image_url`;
  const { data, error } = await admin
    .from(spec.table)
    .select(columns)
    .in(spec.keyColumn, ids);

  if (error) return { error: error.message };
  const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
  return {
    refs: {
      galleryPaths: rows
        .map((row) => (typeof row.storage_path === "string" ? row.storage_path : null))
        .filter((value): value is string => Boolean(value)),
      eventImageUrls: rows
        .map((row) => (typeof row.image_url === "string" ? row.image_url : null))
        .filter((value): value is string => Boolean(value)),
      foundKeys: rows.map((row) => String(row[spec.keyColumn])),
    },
  };
}

async function cleanupCapturedStorage(type: ContentType, refs: StorageCapture): Promise<string | null> {
  if (type === "gallery_items") return cleanupGalleryImages(refs.galleryPaths);
  if (type === "events") return cleanupEventImages(refs.eventImageUrls);
  return null;
}

export async function GET(request: NextRequest) {
  const context = await requireOwner();
  if (!context) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "admin_not_configured" }, { status: 503 });

  const parsedType = typeSchema.safeParse(request.nextUrl.searchParams.get("type"));
  if (!parsedType.success) return NextResponse.json({ error: "invalid_type" }, { status: 400 });
  const spec = specFor(parsedType.data);

  const id = request.nextUrl.searchParams.get("id");
  let query = admin.from(spec.table).select("*").limit(200);
  if (id) {
    query = query.eq(spec.keyColumn, id);
  } else {
    for (const order of spec.orderBy) {
      query = query.order(order.column, {
        ascending: order.ascending ?? true,
        ...(order.nullsFirst === undefined ? {} : { nullsFirst: order.nullsFirst }),
      });
    }
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ type: spec.type, items: data ?? [] });
}

export async function PATCH(request: Request) {
  const context = await requireOwner();
  if (!context) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const body = (await request.json().catch(() => null)) as
    | { type?: string; id?: string; patch?: Record<string, unknown> }
    | null;

  const parsedType = typeSchema.safeParse(body?.type);
  if (!parsedType.success) return NextResponse.json({ error: "invalid_type" }, { status: 400 });
  if (!body?.id || typeof body.id !== "string") {
    return NextResponse.json({ error: "id_required" }, { status: 400 });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "admin_not_configured" }, { status: 503 });

  const spec = specFor(parsedType.data);
  const patch = sanitizePatch(parsedType.data, body.patch ?? {});
  if (parsedType.data === "events") {
    delete patch.review_status;
  }
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "no_valid_fields" }, { status: 400 });
  }

  const { data, error } = await admin
    .from(spec.table)
    .update(patch)
    .eq(spec.keyColumn, body.id)
    .select("*")
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAudit(context.supabase, "master_edit", spec.type, body.id, {
    fields: Object.keys(patch),
  });
  return NextResponse.json({ item: data });
}

export async function POST(request: Request) {
  const context = await requireOwner();
  if (!context) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const parsed = bulkSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_input" }, { status: 400 });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "admin_not_configured" }, { status: 503 });

  const spec = specFor(parsed.data.type);

  if (parsed.data.action === "delete") {
    if (!spec.deletable) {
      return NextResponse.json({ error: "delete_not_supported" }, { status: 400 });
    }
    if (parsed.data.type === "announcements") {
      const { data: owned, error: ownershipError } = await admin
        .from("announcements")
        .select("id,author_id")
        .in("id", parsed.data.ids);
      if (ownershipError) return NextResponse.json({ error: ownershipError.message }, { status: 400 });
      if ((owned ?? []).some((item) => item.author_id !== context.user.id)) {
        return NextResponse.json({ error: "only_own_announcements_can_be_deleted" }, { status: 403 });
      }
    }

    const captured = await captureStorageRefs(admin, parsed.data.type, parsed.data.ids);
    if ("error" in captured) return NextResponse.json({ error: captured.error }, { status: 400 });

    const { error } = await admin.from(spec.table).delete().in(spec.keyColumn, parsed.data.ids);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    const warning = await cleanupCapturedStorage(parsed.data.type, captured.refs);
    await logAudit(context.supabase, "master_bulk_delete", spec.type, parsed.data.ids[0], {
      count: parsed.data.ids.length,
    });
    return NextResponse.json({
      ok: true,
      affected: parsed.data.ids.length,
      ...(warning ? { warning } : {}),
    });
  }

  const patch = sanitizePatch(parsed.data.type, parsed.data.patch ?? {});
  if (parsed.data.type === "events") {
    delete patch.review_status;
  }
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "no_valid_fields" }, { status: 400 });
  }

  const { error } = await admin.from(spec.table).update(patch).in(spec.keyColumn, parsed.data.ids);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAudit(context.supabase, "master_bulk_edit", spec.type, parsed.data.ids[0], {
    count: parsed.data.ids.length,
    fields: Object.keys(patch),
  });
  return NextResponse.json({ ok: true, affected: parsed.data.ids.length });
}

export async function DELETE(request: NextRequest) {
  const context = await requireOwner();
  if (!context) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const parsedType = typeSchema.safeParse(request.nextUrl.searchParams.get("type"));
  const id = request.nextUrl.searchParams.get("id");
  if (!parsedType.success) return NextResponse.json({ error: "invalid_type" }, { status: 400 });
  if (!id) return NextResponse.json({ error: "id_required" }, { status: 400 });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "admin_not_configured" }, { status: 503 });

  const spec = specFor(parsedType.data);
  if (!spec.deletable) {
    return NextResponse.json({ error: "delete_not_supported" }, { status: 400 });
  }

  if (parsedType.data === "announcements") {
    const { data: announcement, error: ownershipError } = await admin
      .from("announcements")
      .select("id,author_id")
      .eq("id", id)
      .maybeSingle();
    if (ownershipError) return NextResponse.json({ error: ownershipError.message }, { status: 400 });
    if (!announcement) return NextResponse.json({ error: "announcement_not_found" }, { status: 404 });
    if (announcement.author_id !== context.user.id) {
      return NextResponse.json({ error: "only_own_announcements_can_be_deleted" }, { status: 403 });
    }
  }

  const captured = await captureStorageRefs(admin, parsedType.data, [id]);
  if ("error" in captured) return NextResponse.json({ error: captured.error }, { status: 400 });
  if (
    (parsedType.data === "gallery_items" || parsedType.data === "events") &&
    !captured.refs.foundKeys.includes(id)
  ) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const { error } = await admin.from(spec.table).delete().eq(spec.keyColumn, id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const warning = await cleanupCapturedStorage(parsedType.data, captured.refs);
  await logAudit(context.supabase, "master_delete", spec.type, id, { table: spec.table });
  return NextResponse.json({ ok: true, ...(warning ? { warning } : {}) });
}
