import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabasePublicEnv } from "@/lib/env";

/**
 * Server-side Supabase client. Uses only the public anon key.
 * The service-role key is never used here.
 */
export async function createClient() {
  const env = getSupabasePublicEnv();
  if (!env) return null;

  const cookieStore = await cookies();

  return createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(items) {
        try {
          for (const { name, value, options } of items) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component, where response cookies cannot be set.
          // The browser client refreshes its own session; protected pages and
          // mutating APIs still verify the user server-side.
        }
      },
    },
  });
}
