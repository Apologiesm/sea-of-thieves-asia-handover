import { galleryEmbedUrl } from "./media.ts";
import type { GalleryItem } from "@/lib/m8/types";

type ReviewItem = Pick<GalleryItem, "media_kind" | "publicUrl" | "source_type" | "provider" | "external_url">;

export type ReviewGate = {
  blocked: boolean;
  hint: string;
};

/**
 * Videos need an explicit review before a moderator can confirm them.
 * Direct uploads and provider links both play inside the review card, so
 * opening a second tab is never required. The iframe providers do not expose
 * play events, so those submissions use the confirmation checkbox instead.
 */
export function reviewGate(item: ReviewItem, state: { played: boolean }): ReviewGate {
  if (item.media_kind !== "video") {
    return { blocked: false, hint: "I reviewed this submission and its description." };
  }
  if (item.source_type === "link" && item.provider !== "direct") {
    if (galleryEmbedUrl(item)) {
      return {
        blocked: false,
        hint: "I watched this video in the preview and reviewed its description.",
      };
    }
    return {
      blocked: true,
      hint: "This video has no inline preview. Reject it or ask the uploader for a working link.",
    };
  }
  if (item.publicUrl) {
    return state.played
      ? { blocked: false, hint: "I played this video and reviewed its description." }
      : { blocked: true, hint: "Play the video in the preview, then confirm you reviewed it." };
  }
  return {
    blocked: true,
    hint: "This video has no inline preview. Reject it or ask the uploader for a working link.",
  };
}
