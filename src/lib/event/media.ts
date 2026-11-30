export type EventCoverKind = "image" | "video";

const IMAGE_EXTENSION = /\.(avif|gif|jpe?g|png|webp)$/i;
const VIDEO_EXTENSION = /\.(mp4|webm|ogv|ogg|m4v)$/i;

function isLocalDevUrl(url: URL): boolean {
  if (url.protocol !== "http:") return false;
  return url.hostname === "127.0.0.1" || url.hostname === "localhost";
}

/**
 * Parse a direct cover URL. Only HTTPS URLs and the local Supabase origin are
 * accepted; provider pages such as YouTube are deliberately rejected because
 * the cover renderer is a direct image/video element, not an embed.
 */
export function eventCoverKind(raw: string | null | undefined): EventCoverKind | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!value || value.length > 2000) return null;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  if (url.protocol !== "https:" && !isLocalDevUrl(url)) return null;

  const pathname = url.pathname.toLowerCase();
  if (IMAGE_EXTENSION.test(pathname)) return "image";
  if (VIDEO_EXTENSION.test(pathname)) return "video";
  return null;
}

export function normalizeEventCoverUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.toString().replace(/[?&]+$/, "");
  } catch {
    return value;
  }
}

export function eventCoverError(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (value.length > 2000) return "Cover links must be 2,000 characters or fewer.";
  if (eventCoverKind(value)) return null;
  return "Paste a direct HTTPS image, GIF, MP4, WebM, OGV, or M4V link. Provider pages such as YouTube are not supported here.";
}