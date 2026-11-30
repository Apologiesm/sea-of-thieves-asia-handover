const EXEMPT_ACCOUNT_PATHS = new Set([
  "/settings",
  "/api/account/delete",
  "/api/profile",
  "/api/profile/timezone",
]);

/**
 * Account controls must stay reachable while a signed-in visitor has not yet
 * joined the Discord server. Community pages and mutations are still gated.
 */
export function isMembershipExempt(pathname: string): boolean {
  return EXEMPT_ACCOUNT_PATHS.has(pathname) || pathname.startsWith("/settings/");
}