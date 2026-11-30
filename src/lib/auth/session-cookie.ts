/**
 * Supabase SSR stores the session in one cookie, or in numbered chunks when
 * the serialised session is too large for a single cookie.
 *
 * Checking for the cookie is intentionally local and cheap. It lets public
 * requests skip a network call to the Auth server when nobody is signed in;
 * it is never used as proof of authentication.
 */
const AUTH_COOKIE = /^sb-.+-auth-token(?:\.\d+)?$/;

export function hasAuthCookie(cookies: ReadonlyArray<{ name: string }>): boolean {
  return cookies.some(({ name }) => AUTH_COOKIE.test(name));
}
