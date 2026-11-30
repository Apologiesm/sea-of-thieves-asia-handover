import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isCurrentGuildMembership } from "@/lib/discord/membership";
import { isMembershipExempt } from "@/lib/auth/membership-gate";
import { hasAuthCookie } from "@/lib/auth/session-cookie";

const MUTATING = new Set(["POST", "PATCH", "PUT", "DELETE"]);

function isAllowedOrigin(origin: string, request: NextRequest): boolean {
  const allowed = new Set<string>([request.nextUrl.origin]);

  // Localhost origins are only trusted during local development.
  if (process.env.NODE_ENV !== "production") {
    allowed.add("http://localhost:3000");
    allowed.add("http://127.0.0.1:3000");
  }

  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) {
    try {
      allowed.add(new URL(configured).origin);
    } catch {
      // Malformed configuration is ignored; request origin still applies.
    }
  }

  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
  if (vercelHost) allowed.add(`https://${vercelHost.replace(/\/$/, "")}`);

  return allowed.has(origin);
}

function isOwnerAccount(user: { email?: string | null }): boolean {
  const ownerEmail = process.env.OWNER_LOGIN_EMAIL?.trim().toLowerCase();
  return Boolean(ownerEmail && user.email?.trim().toLowerCase() === ownerEmail);
}

function isProtectedPage(pathname: string): boolean {
  return (
    pathname === "/profile" ||
    pathname.startsWith("/profile/") ||
    pathname === "/settings" ||
    pathname.startsWith("/settings/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/events/new" ||
    pathname === "/events/manage" ||
    /^\/events\/[^/]+\/edit(?:\/|$)/.test(pathname) ||
    pathname === "/gallery/upload" ||
    pathname === "/report" ||
    pathname === "/community" ||
    pathname.startsWith("/community/")
  );
}

/** Next.js 16 proxy: session refresh, CSRF guard, and Discord membership gate. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const pathname = request.nextUrl.pathname;

  if (MUTATING.has(request.method)) {
    const origin = request.headers.get("origin");
    if (origin && !isAllowedOrigin(origin, request)) {
      return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
    }
  }

  const blockedApiMutation =
    MUTATING.has(request.method) &&
    pathname.startsWith("/api/") &&
    pathname !== "/api/discord/membership";
  const needsMembership =
    (isProtectedPage(pathname) || blockedApiMutation) &&
    !isMembershipExempt(pathname);

  // Public pages do not need an Auth round trip. The browser client refreshes
  // its own session, while protected pages and mutating APIs still verify the
  // user and membership below. Anonymous requests are cheap even there.
  if (!needsMembership || !hasAuthCookie(request.cookies.getAll())) return response;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return response;

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(items) {
        items.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        items.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || isOwnerAccount(user)) return response;

  const { data: membership } = await supabase
    .from("discord_memberships")
    .select("guild_id,is_member")
    .eq("user_id", user.id)
    .maybeSingle();

  if (isCurrentGuildMembership(membership)) return response;

  if (blockedApiMutation) {
    return NextResponse.json(
      { error: "Join the community Discord server before doing that." },
      { status: 403 },
    );
  }

  const joinUrl = request.nextUrl.clone();
  joinUrl.pathname = "/join-discord";
  joinUrl.search = "";
  joinUrl.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(joinUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
