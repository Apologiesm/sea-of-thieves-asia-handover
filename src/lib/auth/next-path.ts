const DEFAULT_NEXT = "/profile";

/**
 * Only allow a normalized, same-origin path with exactly one leading slash.
 * Encoded slashes and backslashes are decoded first because browsers can
 * normalize them into a protocol-relative redirect.
 */
export function safeNextPath(next: string | null, origin: string): string {
  if (!next) return DEFAULT_NEXT;

  let decoded: string;

  try {
    decoded = decodeURIComponent(next);
  } catch {
    return DEFAULT_NEXT;
  }

  if (
    !decoded.startsWith("/") ||
    decoded.startsWith("//") ||
    decoded.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(decoded)
  ) {
    return DEFAULT_NEXT;
  }

  // Never bounce a just-authenticated visitor back into the sign-in page or
  // the OAuth callback. Doing so either loops or consumes a missing code.
  if (decoded === "/login" || decoded.startsWith("/login?") || decoded.startsWith("/login#")) {
    return DEFAULT_NEXT;
  }
  if (decoded === "/auth" || decoded.startsWith("/auth/")) {
    return DEFAULT_NEXT;
  }

  try {
    const target = new URL(next, origin);
    if (target.origin !== origin || !target.pathname.startsWith("/") || target.pathname.startsWith("//")) {
      return DEFAULT_NEXT;
    }
    // Check the normalized path too: `/events/../login` is still the sign-in
    // page after URL resolution and would otherwise loop a signed-in visitor.
    if (/^\/login\/?$/.test(target.pathname) || target.pathname === "/auth" || target.pathname.startsWith("/auth/")) {
      return DEFAULT_NEXT;
    }
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return DEFAULT_NEXT;
  }
}
