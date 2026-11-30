import { NextResponse } from "next/server";
import { requireAdmin, requireModerator, requireUser } from "@/lib/m8/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { galleryLinkSchema, galleryMetaSchema } from "@/lib/m8/validation";
import { parseGalleryLink } from "@/lib/gallery/media";
import { GALLERY_ACCEPTED_TYPES, GALLERY_MAX_IMAGE_BYTES, GALLERY_MAX_VIDEO_BYTES } from "@/lib/content/site-config";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { listGallery } from "@/lib/m8/queries";
import type { NextRequest } from "next/server";
import { getKillSwitches } from "@/lib/site/layout";

export const dynamic = "force-dynamic";

/** Check file signatures, not just the client-supplied MIME type. */
function validSignature(buffer: Uint8Array, mime: string): boolean {
  const at = (offset: number, bytes: number[]) => bytes.every((byte, index) => buffer[offset + index] === byte);
  if (mime === "image/jpeg") return at(0, [0xff, 0xd8, 0xff]);
  if (mime === "image/png") return at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (mime === "image/webp") return at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50]);
  if (mime === "video/mp4") return at(4, [0x66, 0x74, 0x79, 0x70]);
  if (mime === "video/webm") return at(0, [0x1a, 0x45, 0xdf, 0xa3]);
  return false;
}

export async function GET(request: NextRequest) {
  const all = request.nextUrl.searchParams.get("all") === "1";
  if (all) {
    const context = await requireAdmin();
    if (!context) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    const items = await listGallery("pending", true);
    const admin = createAdminClient();
    if (admin && items.length > 0) {
      const ids = [...new Set(items.map((item) => item.uploader_id))];
      const { data: profiles } = await admin
        .from("profiles")
        .select("id,display_name")
        .in("id", ids);
      const names = new Map((profiles ?? []).map((profile) => [profile.id, profile.display_name]));
      for (const item of items) item.uploader_name = names.get(item.uploader_id) ?? null;
    }
    return NextResponse.json({ items });
  }
  return NextResponse.json({ items: await listGallery("approved") });
}

function disabledResponse() {
  return NextResponse.json({ error: "Gallery submissions are paused right now." }, { status: 503 });
}

export async function POST(request: Request) {
  const context = await requireUser();
  if (!context) return NextResponse.json({ error: "Sign in to share media with the gallery." }, { status: 401 });
  const { user, supabase } = context;

  const switches = await getKillSwitches();
  if (!switches.galleryUploads || switches.maintenanceMode) return disabledResponse();

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    if (!rateLimit(`gallery:link:${user.id}`, LIMITS.galleryUpload.limit, LIMITS.galleryUpload.windowMs).allowed) {
      return NextResponse.json({ error: "You are sharing links too quickly. Try again in a minute." }, { status: 429 });
    }

    let body: unknown;
    try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid_json" }, { status: 400 }); }
    const parsed = galleryLinkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Add a link, a caption and short alt text (up to 250 characters)." }, { status: 400 });
    }

    const media = parseGalleryLink(parsed.data.link);
    if (!media.ok) return NextResponse.json({ error: media.error }, { status: 400 });

    const { data: staff } = await supabase.rpc("is_moderator");
    const approved = Boolean(staff);
    const { data, error } = await supabase.from("gallery_items").insert({
      uploader_id: user.id,
      source_type: "link",
      storage_path: null,
      external_url: media.media.url,
      thumbnail_url: media.media.thumbnailUrl,
      provider: media.media.provider,
      media_kind: media.media.mediaKind,
      caption: parsed.data.caption || null,
      alt_text: parsed.data.altText,
      status: approved ? "approved" : "pending",
    }).select("*").single();

    if (error) {
      return NextResponse.json({ error: "That link could not be saved. Try again." }, { status: 400 });
    }
    return NextResponse.json({ item: data, approved }, { status: 201 });
  }

  const moderator = await requireModerator();
  if (!moderator) {
    return NextResponse.json(
      { error: "Only Partners, Staff and Guardians can upload files. Pirates can share a media link instead." },
      { status: 403 },
    );
  }

  if (!rateLimit(`gallery:upload:${user.id}`, LIMITS.galleryUpload.limit, LIMITS.galleryUpload.windowMs).allowed) {
    return NextResponse.json({ error: "You are uploading too quickly. Try again in a minute." }, { status: 429 });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "admin_not_configured" }, { status: 503 });

  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "invalid_form" }, { status: 400 }); }

  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose an image or video file." }, { status: 400 });

  if (!GALLERY_ACCEPTED_TYPES.includes(file.type as (typeof GALLERY_ACCEPTED_TYPES)[number])) {
    return NextResponse.json({ error: "Use a JPG, PNG, WebP, MP4 or WebM file." }, { status: 400 });
  }
  const max = file.type.startsWith("video/") ? GALLERY_MAX_VIDEO_BYTES : GALLERY_MAX_IMAGE_BYTES;
  if (file.size > max) {
    return NextResponse.json({
      error: file.type.startsWith("video/") ? "Video is larger than 50 MB." : "Image is larger than 10 MB.",
    }, { status: 400 });
  }

  const signature = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!validSignature(signature, file.type)) {
    return NextResponse.json({ error: "That file does not match its image or video type." }, { status: 400 });
  }

  const meta = galleryMetaSchema.safeParse({
    caption: form.get("caption") ?? "",
    altText: form.get("altText") ?? "",
  });
  if (!meta.success) {
    return NextResponse.json({ error: "Add a caption and short alt text (up to 250 characters)." }, { status: 400 });
  }

  const extension = file.type.split("/")[1]?.replace("jpeg", "jpg") ?? "bin";
  const storagePath = `user/${user.id}/${crypto.randomUUID()}.${extension}`;

  const { error: uploadError } = await admin.storage
    .from("gallery")
    .upload(storagePath, file, { contentType: file.type, cacheControl: "3600", upsert: false });
  if (uploadError) return NextResponse.json({ error: "The file could not be stored. Try again." }, { status: 400 });

  const { data, error } = await supabase.from("gallery_items").insert({
    uploader_id: user.id,
    source_type: "upload",
    storage_path: storagePath,
    caption: meta.data.caption || null,
    alt_text: meta.data.altText,
    media_kind: file.type.startsWith("video/") ? "video" : "image",
    provider: "upload",
    status: "approved",
  }).select("*").single();

  if (error) {
    await admin.storage.from("gallery").remove([storagePath]);
    return NextResponse.json({ error: "The upload could not be added to the gallery. Try again." }, { status: 400 });
  }

  return NextResponse.json({ item: data, approved: true }, { status: 201 });
}
