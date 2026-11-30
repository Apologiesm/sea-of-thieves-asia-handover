import test from "node:test";
import assert from "node:assert/strict";

import { galleryEmbedUrl, parseGalleryLink, providerLabel } from "../src/lib/gallery/media.ts";

test("YouTube links become a privacy-enhanced embed", () => {
  const result = parseGalleryLink("https://youtu.be/dQw4w9WgXcQ?t=42");
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.media.provider, "youtube");
  assert.equal(result.media.mediaKind, "video");
  assert.equal(result.media.url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(galleryEmbedUrl({ provider: "youtube", external_url: result.media.url }), "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0");
});

test("Vimeo and Streamable links resolve to player URLs", () => {
  const vimeo = parseGalleryLink("https://vimeo.com/76979871");
  assert.equal(vimeo.ok, true);
  if (vimeo.ok) {
    assert.equal(vimeo.media.provider, "vimeo");
    assert.equal(galleryEmbedUrl({ provider: "vimeo", external_url: vimeo.media.url }), "https://player.vimeo.com/video/76979871");
  }

  const streamable = parseGalleryLink("https://streamable.com/abc123");
  assert.equal(streamable.ok, true);
  if (streamable.ok) {
    assert.equal(streamable.media.provider, "streamable");
    assert.equal(galleryEmbedUrl({ provider: "streamable", external_url: streamable.media.url }), "https://streamable.com/e/abc123");
  }
});

test("direct image and video links keep their media kind", () => {
  const image = parseGalleryLink("https://cdn.example.com/crew/shot.webp?size=large");
  assert.equal(image.ok, true);
  if (image.ok) {
    assert.equal(image.media.mediaKind, "image");
    assert.equal(image.media.provider, "direct");
    assert.match(image.media.url, /shot\.webp\?size=large$/);
  }

  const video = parseGalleryLink("https://cdn.example.com/crew/clip.mp4");
  assert.equal(video.ok, true);
  if (video.ok) assert.equal(video.media.mediaKind, "video");
});

test("unsafe or unsupported links are rejected before storage", () => {
  for (const link of [
    "javascript:alert(1)",
    "http://localhost/shot.png",
    "http://127.0.0.1/shot.png",
    "http://192.168.1.10/shot.png",
    "http://172.20.0.1/shot.png",
    "https://example.com/watch-not-media",
    "https://user:pass@example.com/shot.png",
  ]) {
    const result = parseGalleryLink(link);
    assert.equal(result.ok, false, link);
  }
});

test("provider labels stay human-readable", () => {
  assert.equal(providerLabel("youtube"), "YouTube");
  assert.equal(providerLabel("direct"), "Direct link");
  assert.equal(providerLabel("upload"), "Uploaded");
});
test("a bare trailing query delimiter is removed from direct media", () => {
  const result = parseGalleryLink("https://cdn.example.com/crew/clip.mp4?token=abc&");
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.media.url, "https://cdn.example.com/crew/clip.mp4?token=abc");
    assert.equal(result.media.mediaKind, "video");
  }
});
