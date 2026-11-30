import test from "node:test";
import assert from "node:assert/strict";
import { safeNextPath } from "../src/lib/auth/next-path.ts";

const origin = "https://sea.example";

test("missing and same-origin next paths are handled safely", () => {
  assert.equal(safeNextPath(null, origin), "/profile");
  assert.equal(safeNextPath("/events/abc?tab=roster#top", origin), "/events/abc?tab=roster#top");
});

test("protocol-relative, backslash, and control-character paths are rejected", () => {
  assert.equal(safeNextPath("//evil.example", origin), "/profile");
  assert.equal(safeNextPath("/%2Fevil.example", origin), "/profile");
  assert.equal(safeNextPath("/\\evil.example", origin), "/profile");
  assert.equal(safeNextPath("/events\nignored", origin), "/profile");
});

test("a signed-in visitor is never sent back to sign in or the OAuth callback", () => {
  assert.equal(safeNextPath("/login", origin), "/profile");
  assert.equal(safeNextPath("/login?next=/events", origin), "/profile");
  assert.equal(safeNextPath("/login#form", origin), "/profile");
  assert.equal(safeNextPath("/auth", origin), "/profile");
  assert.equal(safeNextPath("/auth/callback?code=abc", origin), "/profile");
  assert.equal(safeNextPath("/events/../login", origin), "/profile");
  assert.equal(safeNextPath("/x/../auth/callback", origin), "/profile");
  assert.equal(safeNextPath("/%2e%2e/login", origin), "/profile");
  assert.equal(safeNextPath("/login/", origin), "/profile");
});