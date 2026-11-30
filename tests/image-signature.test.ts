import assert from "node:assert/strict";
import test from "node:test";
import { hasValidImageSignature } from "../src/lib/content/image-signature.ts";

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0]);
const gif = new TextEncoder().encode("GIF89a........");
const webp = new TextEncoder().encode("RIFF1234WEBP....");

test("accepts matching image signatures", () => {
  assert.equal(hasValidImageSignature(png, "image/png"), true);
  assert.equal(hasValidImageSignature(jpeg, "image/jpeg"), true);
  assert.equal(hasValidImageSignature(gif, "image/gif"), true);
  assert.equal(hasValidImageSignature(webp, "image/webp"), true);
});

test("rejects mismatched or disguised files", () => {
  assert.equal(hasValidImageSignature(png, "image/jpeg"), false);
  assert.equal(hasValidImageSignature(jpeg, "image/png"), false);
  assert.equal(hasValidImageSignature(gif, "image/webp"), false);
  assert.equal(hasValidImageSignature(new TextEncoder().encode("not an image"), "image/png"), false);
  assert.equal(hasValidImageSignature(png, "image/svg+xml"), false);
});