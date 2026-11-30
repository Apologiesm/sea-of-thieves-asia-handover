import assert from "node:assert/strict";
import test from "node:test";
import { isMembershipExempt } from "../src/lib/auth/membership-gate.ts";

test("account controls are reachable before Discord membership is verified", () => {
  for (const pathname of [
    "/settings",
    "/settings/privacy",
    "/api/account/delete",
    "/api/profile",
    "/api/profile/timezone",
  ]) {
    assert.equal(isMembershipExempt(pathname), true, pathname);
  }

  for (const pathname of [
    "/profile",
    "/community",
    "/events/new",
    "/api/events/abc/registration",
    "/api/account/delete/extra",
    "/api/profile/other",
  ]) {
    assert.equal(isMembershipExempt(pathname), false, pathname);
  }
});