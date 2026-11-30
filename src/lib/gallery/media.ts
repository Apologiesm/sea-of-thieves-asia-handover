export type GalleryMediaKind = "image" | "video";
export type GalleryProvider = "youtube" | "vimeo" | "streamable" | "direct";

export type GalleryLink = {
  /** The member's canonical link, kept for attribution and "open original". */
  url: string;
  mediaKind: GalleryMediaKind;
  provider: GalleryProvider;
  /** A safe embed URL for providers that do not allow raw iframes. */
  embedUrl: string | null;
  thumbnailUrl: string | null;
};

export type GalleryLinkResult =
  | { ok: true; media: GalleryLink }
  | { ok: false; error: string };

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);
const VIMEO_HOSTS = new Set(["vimeo.com", "www.vimeo.com", "player.vimeo.com"]);
const STREAMABLE_HOSTS = new Set(["streamable.com", "www.streamable.com"]);

const IMAGE_EXTENSION = /\.(avif|gif|jpe?g|png|webp)$/i;
const VIDEO_EXTENSION = /\.(mp4|webm|ogv|ogg)$/i;
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^\d{5,12}$/;
const STREAMABLE_ID = /^[a-z0-9]+$/i;

function hostOf(url: URL): string {
  return url.hostname.toLowerCase().replace(/\.$/, "");
}

/**
 * Some copied links end in a bare "?" or "&" (Discord CDN links do this).
 * Browsers reject those as unsafe media sources even though the file is fine,
 * so keep the query but drop the empty trailing delimiter.
 */
export function cleanMediaUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  return value.trim().replace(/[?&]+$/, "");
}

function safeUrl(raw: string): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  const host = hostOf(parsed);
  if (!host) return null;
  // A member link should never point the browser at a local service.
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
  ) {
    return null;
  }
  return parsed;
}

function youtubeId(url: URL): string | null {
  const host = hostOf(url);
  if (host === "youtu.be") {
    const id = url.pathname.split("/").filter(Boolean)[0] ?? "";
    return YOUTUBE_ID.test(id) ? id : null;
  }
  if (!YOUTUBE_HOSTS.has(host)) return null;
  if (url.pathname === "/watch") {
    const id = url.searchParams.get("v") ?? "";
    return YOUTUBE_ID.test(id) ? id : null;
  }
  const parts = url.pathname.split("/").filter(Boolean);
  if (["shorts", "embed", "live", "v"].includes(parts[0] ?? "")) {
    const id = parts[1] ?? "";
    return YOUTUBE_ID.test(id) ? id : null;
  }
  return null;
}

function vimeoId(url: URL): string | null {
  if (!VIMEO_HOSTS.has(hostOf(url))) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  const id = parts[0] === "video" ? parts[1] : parts[0];
  return id && VIMEO_ID.test(id) ? id : null;
}

function streamableId(url: URL): string | null {
  if (!STREAMABLE_HOSTS.has(hostOf(url))) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  const id = parts[0] === "e" ? parts[1] : parts[0];
  return id && STREAMABLE_ID.test(id) ? id : null;
}

/**
 * Normalise a member-supplied media link.
 *
 * This is deliberately a pure validation step: no provider API is called and
 * no remote page is fetched. Only known provider URL shapes and direct media
 * extensions become playable content, which keeps iframes predictable and
 * avoids turning a submission into a server-side request.
 */
export function parseGalleryLink(raw: string): GalleryLinkResult {
  if (!raw || raw.trim().length > 2000) {
    return { ok: false, error: "Paste a full link under 2,000 characters." };
  }
  const url = safeUrl(raw);
  if (!url) {
    return { ok: false, error: "Use a normal http:// or https:// media link." };
  }

  const youtube = youtubeId(url);
  if (youtube) {
    return {
      ok: true,
      media: {
        url: `https://www.youtube.com/watch?v=${youtube}`,
        mediaKind: "video",
        provider: "youtube",
        embedUrl: `https://www.youtube-nocookie.com/embed/${youtube}?rel=0`,
        thumbnailUrl: `https://i.ytimg.com/vi/${youtube}/hqdefault.jpg`,
      },
    };
  }

  const vimeo = vimeoId(url);
  if (vimeo) {
    return {
      ok: true,
      media: {
        url: `https://vimeo.com/${vimeo}`,
        mediaKind: "video",
        provider: "vimeo",
        embedUrl: `https://player.vimeo.com/video/${vimeo}`,
        thumbnailUrl: null,
      },
    };
  }

  const streamable = streamableId(url);
  if (streamable) {
    return {
      ok: true,
      media: {
        url: `https://streamable.com/${streamable}`,
        mediaKind: "video",
        provider: "streamable",
        embedUrl: `https://streamable.com/e/${streamable}`,
        thumbnailUrl: null,
      },
    };
  }

  const pathname = url.pathname.toLowerCase();
  if (IMAGE_EXTENSION.test(pathname)) {
    return {
      ok: true,
      media: {
        url: cleanMediaUrl(url.toString()) ?? url.toString(),
        mediaKind: "image",
        provider: "direct",
        embedUrl: null,
        thumbnailUrl: cleanMediaUrl(url.toString()),
      },
    };
  }
  if (VIDEO_EXTENSION.test(pathname)) {
    return {
      ok: true,
      media: {
        url: cleanMediaUrl(url.toString()) ?? url.toString(),
        mediaKind: "video",
        provider: "direct",
        embedUrl: null,
        thumbnailUrl: null,
      },
    };
  }

  return {
    ok: false,
    error:
      "That link is not a direct image/video or a supported YouTube, Vimeo or Streamable video.",
  };
}

/** Derive the iframe/player URL for a stored link item. */
export function galleryEmbedUrl(item: {
  provider: string | null;
  external_url: string | null;
}): string | null {
  if (!item.external_url) return null;
  const url = safeUrl(item.external_url);
  if (!url) return null;
  if (item.provider === "youtube") {
    const id = youtubeId(url);
    return id ? `https://www.youtube-nocookie.com/embed/${id}?rel=0` : null;
  }
  if (item.provider === "vimeo") {
    const id = vimeoId(url);
    return id ? `https://player.vimeo.com/video/${id}` : null;
  }
  if (item.provider === "streamable") {
    const id = streamableId(url);
    return id ? `https://streamable.com/e/${id}` : null;
  }
  return null;
}

export function providerLabel(provider: string | null): string {
  if (provider === "youtube") return "YouTube";
  if (provider === "vimeo") return "Vimeo";
  if (provider === "streamable") return "Streamable";
  if (provider === "direct") return "Direct link";
  return "Uploaded";
}
