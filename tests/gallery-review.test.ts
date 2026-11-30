import assert from "node:assert/strict";
import test from "node:test";
import { reviewGate } from "../src/lib/gallery/review.ts";

const directVideo = {
  media_kind: "video" as const,
  publicUrl: "https://cdn.example.test/clip.mp4",
  source_type: "upload" as const,
  provider: "upload",
  external_url: null,
};

const linkedVideo = {
  media_kind: "video" as const,
  publicUrl: null,
  source_type: "link" as const,
  provider: "vimeo",
  external_url: "https://vimeo.com/123456789",
};

test("a direct video cannot be confirmed until it has played", () => {
  assert.equal(reviewGate(directVideo, { played: false }).blocked, true);
  const played = reviewGate(directVideo, { played: true });
  assert.equal(played.blocked, false);
  assert.match(played.hint, /played/);
});

test("a provider video is confirmed from the inline preview", () => {
  const preview = reviewGate(linkedVideo, { played: false });
  assert.equal(preview.blocked, false);
  assert.match(preview.hint, /preview/);
  assert.doesNotMatch(preview.hint, /open the original/i);
});

test("a video without any inline preview stays blocked", () => {
  const unplayable = { ...linkedVideo, provider: "direct", publicUrl: null };
  const gate = reviewGate(unplayable, { played: false });
  assert.equal(gate.blocked, true);
  assert.match(gate.hint, /no inline preview/i);
});

test("a provider label without a usable embed stays blocked", () => {
  const malformed = { ...linkedVideo, external_url: "https://vimeo.com/not-a-video" };
  const gate = reviewGate(malformed, { played: false });
  assert.equal(gate.blocked, true);
  assert.match(gate.hint, /no inline preview/i);
});

test("images and other non-video media do not require a play gate", () => {
  const image = { ...directVideo, media_kind: "image" as const };
  assert.equal(reviewGate(image, { played: false }).blocked, false);
});
