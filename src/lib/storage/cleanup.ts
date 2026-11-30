import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

const GALLERY_BUCKET = "gallery";
const MEDIA_BUCKET = "media";
const STORAGE_WARNING = "storage_cleanup_failed";

type SupabaseAdmin = NonNullable<ReturnType<typeof createAdminClient>>;

/**
 * Resolve a public Storage URL to an object path, but only for this project's
 * public media bucket. External URLs, local /media paths and other buckets are
 * deliberately left alone.
 */
export function eventImageStoragePath(imageUrl: string | null | undefined): string | null {
  if (!imageUrl) return null;

  const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!projectUrl) return null;

  try {
    const url = new URL(imageUrl);
    const projectOrigin = new URL(projectUrl).origin;
    if (url.origin !== projectOrigin) return null;

    const prefix = `/storage/v1/object/public/${MEDIA_BUCKET}/`;
    if (!url.pathname.startsWith(prefix)) return null;

    const path = decodeURIComponent(url.pathname.slice(prefix.length));
    if (!path || path.startsWith("/") || path.split("/").includes("..")) return null;
    return path;
  } catch {
    return null;
  }
}

async function removeExactObject(
  admin: SupabaseAdmin,
  bucket: string,
  path: string,
): Promise<string | null> {
  const { error } = await admin.storage.from(bucket).remove([path]);
  if (error) {
    console.error(`[storage] Could not remove ${bucket}/${path}: ${error.message}`);
    return STORAGE_WARNING;
  }
  return null;
}

/** Best-effort cleanup for a gallery row's exact storage_path. */
export async function cleanupGalleryImage(storagePath: string | null | undefined): Promise<string | null> {
  if (!storagePath) return null;
  const path = storagePath.trim();
  if (!path || path.startsWith("/") || path.startsWith("http") || path.split("/").includes("..")) {
    console.error("[storage] Refusing to remove an invalid gallery path");
    return STORAGE_WARNING;
  }

  const admin = createAdminClient();
  if (!admin) {
    console.error("[storage] Could not remove gallery object: admin client is not configured");
    return STORAGE_WARNING;
  }
  return removeExactObject(admin, GALLERY_BUCKET, path);
}

/**
 * Remove an event image only after its row is gone and only if no remaining
 * event still points at the same public URL.
 *
 * The reference check is intentionally one existence query after the delete.
 * Two simultaneous deletes of events sharing an image can race and orphan one
 * object. An orphan is harmless; deleting an image still used by another event
 * is not. A failed reference query also leaves the object in place.
 */
export async function cleanupEventImage(imageUrl: string | null | undefined): Promise<string | null> {
  if (!imageUrl) return null;

  // External covers, /media paths, and other buckets are not owned by this
  // project's Storage. There is nothing to delete, and warning here would make
  // every external cover look like a failed cleanup.
  const path = eventImageStoragePath(imageUrl);
  if (!path) return null;

  const admin = createAdminClient();
  if (!admin) {
    console.error("[storage] Could not check event image references: admin client is not configured");
    return STORAGE_WARNING;
  }

  const { count, error } = await admin
    .from("events")
    .select("id", { count: "exact", head: true })
    .eq("image_url", imageUrl);

  if (error) {
    console.error(`[storage] Could not check remaining event image references: ${error.message}`);
    return STORAGE_WARNING;
  }
  if ((count ?? 0) > 0) return null;

  return removeExactObject(admin, MEDIA_BUCKET, path);
}

export async function cleanupGalleryImages(
  storagePaths: Array<string | null | undefined>,
): Promise<string | null> {
  let warning: string | null = null;
  for (const path of new Set(storagePaths.filter((value): value is string => Boolean(value)))) {
    warning = (await cleanupGalleryImage(path)) ?? warning;
  }
  return warning;
}

export async function cleanupEventImages(
  imageUrls: Array<string | null | undefined>,
): Promise<string | null> {
  let warning: string | null = null;
  for (const url of new Set(imageUrls.filter((value): value is string => Boolean(value)))) {
    warning = (await cleanupEventImage(url)) ?? warning;
  }
  return warning;
}
