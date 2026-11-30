export type GuideRecord = {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  image_url: string | null;
  body: string;
  category: string | null;
  tags: string[] | null;
  reading_minutes: number;
  author_id: string | null;
  author_name: string | null;
  status: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type AnnouncementRecord = {
  id: string;
  title: string;
  slug: string;
  body: string;
  category: string | null;
  cover_image_url: string | null;
  author_name: string | null;
  author_id?: string | null;
  pinned: boolean;
  status: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type GallerySource = "upload" | "link";
export type GalleryMediaKind = "image" | "video";

export type GalleryItem = {
  id: string;
  uploader_id: string;
  storage_path: string | null;
  caption: string | null;
  alt_text: string | null;
  status: "pending" | "approved" | "rejected";
  moderated_by: string | null;
  moderated_at: string | null;
  created_at: string;
  updated_at: string;
  source_type: GallerySource;
  media_kind: GalleryMediaKind;
  external_url: string | null;
  thumbnail_url: string | null;
  provider: string | null;
  is_enabled?: boolean;
  is_featured?: boolean;
  sort_order?: number;
  /** Playable URL: a signed upload URL or the direct external media URL. */
  publicUrl?: string | null;
  /** Safe image for a card or social preview. */
  previewUrl?: string | null;
  /** Display name supplied only by the moderation queue. */
  uploader_name?: string | null;
};

export type ReportRecord = {
  id: string;
  reporter_id: string;
  target_type: string;
  target_id: string;
  reason: string;
  details: string | null;
  status: string;
  assigned_to: string | null;
  created_at: string;
};

export type AuditRecord = {
  id: string;
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  target_ref: string | null;
  metadata: Record<string, unknown>;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
};

export type CommentRecord = {
  id: string;
  target_type: string;
  target_id: string;
  author_id: string;
  body: string;
  status: string;
  created_at: string;
};
