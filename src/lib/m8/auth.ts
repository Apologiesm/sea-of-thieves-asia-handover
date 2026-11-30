import { cookies } from "next/headers";
import { hasAuthCookie } from "@/lib/auth/session-cookie";
import { createClient } from "@/lib/supabase/server";

/** Env flags are case-insensitive so "True" cannot silently hide the form. */
export function ownerLoginEnabled() {
  return process.env.OWNER_LOGIN_ENABLED?.trim().toLowerCase() === "true";
}

export async function requireUser() {
  const cookieStore = await cookies();
  if (!hasAuthCookie(cookieStore.getAll())) return null;

  const supabase = await createClient();
  if (!supabase) return null;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  return { supabase, user };
}

export async function requireModerator() {
  const context = await requireUser();
  if (!context) return null;
  const { data } = await context.supabase.rpc("is_moderator");
  if (!data) return null;
  return context;
}

export async function requireAdmin() {
  const context = await requireUser();
  if (!context) return null;
  const { data } = await context.supabase.rpc("is_admin");
  if (!data) return null;
  return context;
}

export async function requireOwner() {
  const context = await requireUser();
  if (!context) return null;
  const { data } = await context.supabase.rpc("is_owner_role");
  if (!data) return null;
  return context;
}

type AuditOptions = {
  /**
   * The database trigger already wrote the durable row for this action. A
   * supplementary API row may fail without failing the content write.
   */
  durable?: boolean;
};

export async function logAudit(
  supabase: Awaited<ReturnType<typeof createClient>>,
  action: string,
  targetType: string,
  targetId: string,
  metadata: Record<string, unknown> = {},
  options: AuditOptions = {},
) {
  if (!supabase) return;

  const { error } = await supabase.rpc("log_admin_action", {
    p_action: action,
    p_target_type: targetType,
    p_target_ref: targetId,
    p_metadata: metadata,
  });

  if (!error) return;

  console.error("Audit write failed", {
    action,
    targetType,
    targetId,
    durable: Boolean(options.durable),
    error: error.message,
  });

  // Trigger-backed actions (event create/update) already have a durable row in
  // the same transaction as the content write. Logging the supplementary row's
  // failure is enough; turning it into a 500 would make a cosmetic problem
  // fail a successful request. Actions with no trigger (settings, layout,
  // sync, official updates, master edits, moderation) have no fallback, so
  // they fail loudly instead.
  if (!options.durable) {
    throw new Error(`Audit write failed for ${action}`);
  }
}
