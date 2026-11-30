import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/m8/auth";
import { requireEventPermission } from "@/lib/community/access";
import { updateRegistrationSchema } from "@/lib/community/validation";
import { helperFailure } from "@/lib/community/errors";
import { registrationFailure } from "@/lib/event/registration-errors";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string; userId: string }> };
const uuidSchema = z.string().uuid();

export async function PATCH(request: Request, { params }: Context) {
  const { id, userId } = await params;
  const context = await requireUser();
  if (!context) return NextResponse.json({ error: "Sign in to manage registrations." }, { status: 401 });

  if (!uuidSchema.safeParse(userId).success) {
    return NextResponse.json({ error: "Registration not found." }, { status: 404 });
  }

  if (!rateLimit(`community:checkin:${context.user.id}`, LIMITS.checkin.limit, LIMITS.checkin.windowMs).allowed) {
    return NextResponse.json({ error: "Too many registration changes. Try again later." }, { status: 429 });
  }

  const access = await requireEventPermission(context.supabase, context.user.id, id, "manage_registrations");
  if (!access) return NextResponse.json({ error: "You do not have permission to manage registrations for this event." }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Registration request was not valid JSON." }, { status: 400 });
  }

  const parsed = updateRegistrationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Registration request was invalid." }, { status: 400 });
  }

  const { data: target, error: targetError } = await context.supabase
    .from("event_registrations")
    .select("status, checked_in_at")
    .eq("event_id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (targetError) {
    return NextResponse.json({ error: "Could not read the registration." }, { status: 500 });
  }
  if (!target) return NextResponse.json({ error: "Registration not found." }, { status: 404 });

  if (parsed.data.checkedIn === true && target.status !== "registered") {
    return NextResponse.json({ error: "Only a registered pirate can be checked in." }, { status: 409 });
  }
  if (parsed.data.checkedIn === true && target.checked_in_at) {
    return NextResponse.json({ ok: true });
  }

  const update: { status?: "registered" | "cancelled"; checked_in_at?: string | null } = {};
  if (parsed.data.status) update.status = parsed.data.status;
  if (parsed.data.checkedIn !== undefined) {
    update.checked_in_at = parsed.data.checkedIn ? new Date().toISOString() : null;
  }

  const { data: updated, error } = await context.supabase
    .from("event_registrations")
    .update(update)
    .eq("event_id", id)
    .eq("user_id", userId)
    .select("user_id")
    .maybeSingle();

  if (error) {
    const mapped = registrationFailure(error.message, error.code, "");
    if (mapped.status !== 500) {
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }
    const fallback = helperFailure(error.message, "Could not update the registration. Please try again.");
    return NextResponse.json({ error: fallback.error }, { status: fallback.status });
  }
  if (!updated) return NextResponse.json({ error: "Registration changed. Refresh and try again." }, { status: 409 });

  return NextResponse.json({ ok: true });
}
