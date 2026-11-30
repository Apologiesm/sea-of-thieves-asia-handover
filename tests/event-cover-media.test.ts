import assert from "node:assert/strict";
import test from "node:test";
import { eventCoverError, eventCoverKind, normalizeEventCoverUrl } from "../src/lib/event/media.ts";

test("detects direct image and GIF covers", () => {
  assert.equal(eventCoverKind("https://cdn.example.com/cover.png"), "image");
  assert.equal(eventCoverKind("https://cdn.example.com/cover.JPG?size=large"), "image");
  assert.equal(eventCoverKind("https://cdn.example.com/cover.webp"), "image");
  assert.equal(eventCoverKind("https://cdn.example.com/cover.gif"), "image");
});

test("detects direct video covers", () => {
  assert.equal(eventCoverKind("https://cdn.example.com/trailer.mp4"), "video");
  assert.equal(eventCoverKind("https://cdn.example.com/trailer.webm"), "video");
  assert.equal(eventCoverKind("https://cdn.example.com/trailer.ogv"), "video");
  assert.equal(eventCoverKind("https://cdn.example.com/trailer.m4v"), "video");
});

test("rejects provider pages, insecure URLs, and unknown extensions", () => {
  assert.equal(eventCoverKind("https://www.youtube.com/watch?v=abc"), null);
  assert.equal(eventCoverKind("https://vimeo.com/123456"), null);
  assert.equal(eventCoverKind("http://cdn.example.com/cover.png"), null);
  assert.equal(eventCoverKind("javascript:alert(1)"), null);
  assert.equal(eventCoverKind("https://cdn.example.com/cover"), null);
  assert.equal(eventCoverKind("https://user:pass@cdn.example.com/cover.png"), null);
  assert.equal(eventCoverKind("ftp://cdn.example.com/cover.png"), null);
});

test("allows the local Supabase origin for development uploads", () => {
  assert.equal(eventCoverKind("http://127.0.0.1:54321/storage/v1/object/public/media/a.png"), "image");
  assert.equal(eventCoverKind("http://localhost:54321/storage/v1/object/public/media/a.png"), "image");
});

test("cover error is null for valid input and useful otherwise", () => {
  assert.equal(eventCoverError(""), null);
  assert.equal(eventCoverError(" https://cdn.example.com/cover.gif "), null);
  assert.match(eventCoverError("https://youtu.be/abc") ?? "", /direct HTTPS/i);
});

test("normalization trims input and preserves the link", () => {
  assert.equal(
    normalizeEventCoverUrl("  https://cdn.example.com/cover.png  "),
    "https://cdn.example.com/cover.png",
  );
  assert.equal(normalizeEventCoverUrl("   "), null);
});