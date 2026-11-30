import { createClient } from "@supabase/supabase-js";
import { getSupabasePublicEnv } from "@/lib/env";

/**
 * Anonymous Supabase client for public, cacheable reads.
 *
 * It deliberately does not read cookies, so it can be used inside a Next.js
 * cache without making every page dynamic just to load site-wide settings.
 */
export function createPublicClient() {
  const env = getSupabasePublicEnv();
  if (!env) return null;

  return createClient(env.url, env.anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
