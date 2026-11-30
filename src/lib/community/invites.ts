import { createHash, randomBytes } from "node:crypto";

export const HELPER_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** 32 random bytes, base64url encoded; the raw token is shown once. */
export function createHelperInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Only this SHA-256 hex digest is stored and audited. */
export function hashHelperInviteToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function isHelperInviteToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

export function helperInviteUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, "")}/community/invite/${token}`;
}

export function helperInviteExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + HELPER_INVITE_TTL_MS);
}
