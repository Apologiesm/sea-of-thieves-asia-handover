import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

function deletionFailure(message: string | undefined) {
  const text = message ?? "";
  if (text.includes("last owner")) {
    return NextResponse.json(
      { error: "You are the last Guardian. Add or promote another Guardian before deleting your account." },
      { status: 409 },
    );
  }
  if (text.includes("authentication required")) {
    return NextResponse.json({ error: "Sign in to delete your account." }, { status: 401 });
  }
  return NextResponse.json(
    { error: "Your account could not be deleted. No changes were made; please try again." },
    { status: 500 },
  );
}

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  if (!rateLimit(`account:delete:${user.id}`, 3, 60 * 60 * 1000).allowed) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let confirmation: { confirm?: string };
  try {
    confirmation = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  if (confirmation.confirm !== "DELETE") {
    return NextResponse.json({ error: "confirmation_required" }, { status: 400 });
  }

  // Verify the service-role client can actually delete auth users before
  // touching any app data. A missing or invalid key must not leave a profile
  // deleted while the login remains.
  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "admin_not_configured" }, { status: 503 });
  }
  const { data: authUser, error: adminError } = await admin.auth.admin.getUserById(user.id);
  if (adminError || !authUser.user) {
    console.error(`[account] Admin preflight failed for ${user.id}: ${adminError?.message ?? "user not found"}`);
    return NextResponse.json(
      { error: "Account deletion is not available right now. No changes were made." },
      { status: 503 },
    );
  }

  // Guard-only RPC. It refuses to proceed when the caller is the last owner,
  // but deliberately does not delete the profile: the auth-user cascade below
  // removes all app rows atomically, so a failed auth delete leaves everything
  // intact.
  const { error: guardError } = await supabase.rpc("assert_self_deletion_allowed");
  if (guardError) return deletionFailure(guardError.message);

  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteError) {
    console.error(`[account] Auth deletion failed for ${user.id}: ${deleteError.message}`);
    // The database trigger is the race-safe final guard; surface its refusal
    // the same way as the RPC guard.
    if (deleteError.message.includes("last owner")) {
      return deletionFailure(deleteError.message);
    }
    return NextResponse.json(
      { error: "Your account could not be deleted. No changes were made; please try again." },
      { status: 500 },
    );
  }

  // The auth deletion cascaded to profiles and dependent rows. Record the
  // self-delete after the fact; a failed audit must not report a failed delete.
  const { error: auditError } = await admin.from("audit_log").insert({
    actor_id: null,
    action: "self_delete",
    target_type: "profile",
    target_id: user.id,
    metadata: { source: "api", auth_user_deleted: true },
  });
  if (auditError) console.error(`[account] Audit insert failed for ${user.id}: ${auditError.message}`);

  await supabase.auth.signOut();
  return NextResponse.json({ ok: true });
}