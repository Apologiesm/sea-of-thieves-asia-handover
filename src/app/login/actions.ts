"use server";

import { timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { logAudit, ownerLoginEnabled } from "@/lib/m8/auth";

export type OwnerLoginState = { error: string | null };

function passwordMatches(given: string, expected: string) {
  const a = Buffer.from(given, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Temporary owner entrance.
 *
 * The public form accepts the short owner passphrase, then exchanges it
 * server-side for a real Supabase session belonging to the owner account. The
 * account's own password never reaches the browser, and every admin page still
 * authorises that session through the normal RLS helpers.
 */
export async function ownerSignIn(
  _previous: OwnerLoginState,
  formData: FormData,
): Promise<OwnerLoginState> {
  if (!ownerLoginEnabled()) {
    return { error: "Guardian access is not enabled." };
  }

  const expected = process.env.OWNER_ACCESS_PASSWORD;
  const email = process.env.OWNER_LOGIN_EMAIL;
  const accountPassword = process.env.OWNER_LOGIN_PASSWORD;
  if (!expected || !email || !accountPassword) {
    return { error: "Guardian access is not configured on this deployment." };
  }

  const store = await headers();
  const ip = store.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!rateLimit(`owner-login:${ip}`, 5, 15 * 60 * 1000).allowed) {
    return { error: "Too many attempts. Try again in fifteen minutes." };
  }

  const given = String(formData.get("password") ?? "");
  if (!passwordMatches(given, expected)) {
    return { error: "That password is not correct." };
  }

  const supabase = await createClient();
  if (!supabase) {
    return { error: "Authentication is not configured yet." };
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password: accountPassword,
  });
  if (error || !data.user) {
    return { error: "Guardian sign-in failed. Check the server configuration." };
  }

  await logAudit(supabase, "owner.login", "session", data.user.id, {
    method: "password",
  });

  revalidatePath("/", "layout");
  redirect("/admin");
}
