import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

function sessionCookieNames(request: Request): string[] {
  const header = request.headers.get("cookie");
  if (!header) return [];
  return header
    .split(";")
    .map((part) => part.trim().split("=")[0])
    .filter((name) => name.startsWith("sb-") && name.includes("-auth-token"));
}

export async function POST(request: Request) {
  const supabase = await createClient();
  if (supabase) {
    try {
      await supabase.auth.signOut();
    } catch {
      // Clearing the local session cookies below still signs this browser out.
    }
  }

  const origin = new URL(request.url).origin;
  const response = NextResponse.redirect(`${origin}/`, { status: 303 });
  // If the auth server is unreachable, signOut may not expire the cookie. Clear
  // the Supabase auth cookies explicitly so a failed network call cannot leave
  // the browser looking signed in.
  for (const name of sessionCookieNames(request)) response.cookies.delete(name);
  response.headers.set("Cache-Control", "no-store, max-age=0");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");
  return response;
}