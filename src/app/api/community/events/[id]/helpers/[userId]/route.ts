import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/m8/auth";
import { requireEventPermission } from "@/lib/community/access";
import { canGrantPermissions, type EventHelperPermission } from "@/lib/community/permissions";
import { updateHelperSchema } from "@/lib/community/validation";
import { helperFailure } from "@/lib/community/errors";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string; userId: string }> };
const uuidSchema = z.string().uuid();

export async function PATCH(request: Request, { params }: Context) {
  const { id, userId } = await params;
  const context = await requireUser();
  if (!context) return NextResponse.json({ error: "Sign in to manage helpers." }, { status: 401 });

  if (!uuidSchema.safeParse(userId).success) {
    return NextResponse.json({ error: "Helper not found." }, { status: 404 });
  }
  if (userId === context.user.id) {
    return NextResponse.json({ error: "You cannot change your own helper assignment." }, { status: 403 });
  }

  if (!rateLimit(`community:helper-update:${context.user.id}`, LIMITS.helperUpdate.limit, LIMITS.helperUpdate.windowMs).allowed) {
    return NextResponse.json({ error: "Too many helper changes. Try again later." }, { status: 429 });
  }

  const access = await requireEventPermission(context.supabase, context.user.id, id, "manage_helpers");
  if (!access) return NextResponse.json({ error: "You do not have permission to manage helpers for this event." }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Helper request was not valid JSON." }, { status: 400 });
  }

  const parsed = updateHelperSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Helper request was invalid." }, { status: 400 });
  }

  const { data: target, error: targetError } = await context.supabase
    .from("event_helpers")
    .select("user_id, status, permissions")
    .eq("event_id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (targetError) {
    return NextResponse.json({ error: "Could not read the helper assignment." }, { status: 500 });
  }
  if (!target) return NextResponse.json({ error: "Helper not found." }, { status: 404 });

  const privileged = access.access.is_creator || access.access.is_staff;
  const targetPermissions = (Array.isArray(target.permissions) ? target.permissions : []) as EventHelperPermission[];

  if (targetPermissions.includes("manage_helpers") && !privileged) {
    return NextResponse.json({ error: "Only the event creator or Staff can change another helper manager." }, { status: 403 });
  }
  if (target.status === "revoked" && parsed.data.permissions) {
    return NextResponse.json({ error: "Reinstate the helper before changing permissions." }, { status: 409 });
  }

  if (parsed.data.permissions) {
    if (!canGrantPermissions({
      isOrganizer: privileged,
      actorPermissions: access.access.permissions,
      nextPermissions: parsed.data.permissions,
    })) {
      return NextResponse.json({ error: "You cannot grant a permission you do not hold." }, { status: 403 });
    }
  }

  const update: { permissions?: EventHelperPermission[]; status?: "active" | "revoked" } = {};
  if (parsed.data.permissions) update.permissions = parsed.data.permissions;
  if (parsed.data.status) update.status = parsed.data.status;

  const { data: updated, error } = await context.supabase
    .from("event_helpers")
    .update(update)
    .eq("event_id", id)
    .eq("user_id", userId)
    .select("user_id, status, permissions")
    .maybeSingle();

  if (error) {
    const mapped = helperFailure(error.message, "Could not update the helper. Please try again.");
    return NextResponse.json({ error: mapped.error }, { status: mapped.status });
  }
  if (!updated) return NextResponse.json({ error: "Helper assignment changed. Refresh and try again." }, { status: 409 });

  return NextResponse.json({ ok: true });
}
