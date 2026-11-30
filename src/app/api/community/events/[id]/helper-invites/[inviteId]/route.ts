import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/m8/auth";
import { requireEventPermission } from "@/lib/community/access";
import { helperFailure } from "@/lib/community/errors";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string; inviteId: string }> };
const uuidSchema = z.string().uuid();

export async function DELETE(_request: Request, { params }: Context) {
  const { id, inviteId } = await params;
  const context = await requireUser();
  if (!context) return NextResponse.json({ error: "Sign in to manage helpers." }, { status: 401 });

  if (!uuidSchema.safeParse(inviteId).success) {
    return NextResponse.json({ error: "Invitation not found." }, { status: 404 });
  }

  if (!rateLimit(`community:helper-update:${context.user.id}`, LIMITS.helperUpdate.limit, LIMITS.helperUpdate.windowMs).allowed) {
    return NextResponse.json({ error: "Too many helper changes. Try again later." }, { status: 429 });
  }

  const access = await requireEventPermission(context.supabase, context.user.id, id, "manage_helpers");
  if (!access) return NextResponse.json({ error: "You do not have permission to manage helpers for this event." }, { status: 403 });

  const { error } = await context.supabase.rpc("revoke_event_helper_invite", { p_invite_id: inviteId });
  if (error) {
    const mapped = helperFailure(error.message, "Could not revoke the invitation. Please try again.");
    return NextResponse.json({ error: mapped.error }, { status: mapped.status });
  }

  return NextResponse.json({ ok: true });
}
