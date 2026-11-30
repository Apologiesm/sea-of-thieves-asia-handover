import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ALL_EVENT_HELPER_PERMISSIONS,
  canGrantPermissions,
  isEventHelperPermission,
  type EventHelperPermission,
} from "../src/lib/community/permissions.ts";
import { createHelperInviteToken, hashHelperInviteToken, helperInviteUrl, isHelperInviteToken } from "../src/lib/community/invites.ts";
import { createHelperInviteSchema, updateHelperSchema, updateRegistrationSchema } from "../src/lib/community/validation.ts";

const MANAGER_PERMISSIONS: EventHelperPermission[] = ["manage_registrations", "manage_helpers"];

test("the event creator can grant every permission, including helper management", () => {
  assert.equal(canGrantPermissions({
    isOrganizer: true,
    actorPermissions: ALL_EVENT_HELPER_PERMISSIONS,
    nextPermissions: ALL_EVENT_HELPER_PERMISSIONS,
  }), true);
});

test("a delegated helper manager can only grant permissions they hold and never manage_helpers", () => {
  assert.equal(canGrantPermissions({
    isOrganizer: false,
    actorPermissions: MANAGER_PERMISSIONS,
    nextPermissions: ["manage_registrations"],
  }), true);
  assert.equal(canGrantPermissions({
    isOrganizer: false,
    actorPermissions: MANAGER_PERMISSIONS,
    nextPermissions: ["manage_helpers"],
  }), false);
  assert.equal(canGrantPermissions({
    isOrganizer: false,
    actorPermissions: MANAGER_PERMISSIONS,
    nextPermissions: ["manage_announcements"],
  }), false);
});

test("empty, duplicate, or unknown permissions are rejected", () => {
  assert.equal(canGrantPermissions({
    isOrganizer: true,
    actorPermissions: ALL_EVENT_HELPER_PERMISSIONS,
    nextPermissions: [],
  }), false);
  assert.equal(canGrantPermissions({
    isOrganizer: true,
    actorPermissions: ALL_EVENT_HELPER_PERMISSIONS,
    nextPermissions: ["manage_helpers", "manage_helpers"],
  }), false);
  assert.equal(isEventHelperPermission("delete_event"), false);
});

test("invitation tokens are random, one-time-shaped SHA-256 inputs", () => {
  const token = createHelperInviteToken();
  const second = createHelperInviteToken();
  const hash = hashHelperInviteToken(token);
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(token, second);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.notEqual(hash, token);
  assert.equal(isHelperInviteToken(token), true);
  assert.equal(isHelperInviteToken(`${token}x`), false);
  assert.equal(isHelperInviteToken("not-a-token"), false);
});

test("invite links point at the private community acceptance page", () => {
  assert.equal(
    helperInviteUrl("https://sea.example/", "abc"),
    "https://sea.example/community/invite/abc",
  );
});

test("invite validation requires at least one known permission", () => {
  assert.equal(createHelperInviteSchema.safeParse({ permissions: [] }).success, false);
  assert.equal(createHelperInviteSchema.safeParse({ permissions: ["manage_registrations"] }).success, true);
  assert.equal(createHelperInviteSchema.safeParse({ permissions: ["unknown"] }).success, false);
});

test("helper updates allow status or permissions, never both empty", () => {
  assert.equal(updateHelperSchema.safeParse({ status: "revoked" }).success, true);
  assert.equal(updateHelperSchema.safeParse({ permissions: ["manage_registrations"] }).success, true);
  assert.equal(updateHelperSchema.safeParse({}).success, false);
  assert.equal(updateHelperSchema.safeParse({ status: "revoked", extra: true }).success, false);
});

test("registration updates accept exactly one of status or checkedIn", () => {
  assert.equal(updateRegistrationSchema.safeParse({ status: "cancelled" }).success, true);
  assert.equal(updateRegistrationSchema.safeParse({ checkedIn: true }).success, true);
  assert.equal(updateRegistrationSchema.safeParse({}).success, false);
  assert.equal(updateRegistrationSchema.safeParse({ status: "cancelled", checkedIn: false }).success, false);
});
