import assert from "node:assert/strict";
import { test } from "node:test";
import { hasAuthCookie } from "../src/lib/auth/session-cookie.ts";

test("detects a Supabase session cookie, including numbered chunks", () => {
  assert.equal(hasAuthCookie([{ name: "sb-yszetsslwuegqexkajph-auth-token" }]), true);
  assert.equal(hasAuthCookie([{ name: "sb-yszetsslwuegqexkajph-auth-token.0" }]), true);
  assert.equal(hasAuthCookie([{ name: "sb-local-auth-token.12" }]), true);
});

test("ignores the OAuth verifier and unrelated cookies", () => {
  assert.equal(hasAuthCookie([{ name: "sb-yszetsslwuegqexkajph-auth-token-code-verifier" }]), false);
  assert.equal(hasAuthCookie([{ name: "theme" }, { name: "sb-yszetsslwuegqexkajph-auth-token-backup" }]), false);
});

test("an empty cookie jar is anonymous", () => {
  assert.equal(hasAuthCookie([]), false);
});
