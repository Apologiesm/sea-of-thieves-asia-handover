import { NextResponse } from "next/server";
import { requireUser } from "@/lib/m8/auth";
import { hashHelperInviteToken, isHelperInviteToken } from "@/lib/community/invites";
import { helperFailure } from "@/lib/community/errors";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ token: string }> };

export async function POST(_request: Request, { params }: Context) {
  const { token } = await params;
  const context = await requireUser();
  if (!context) return NextResponse.json({ error: "Sign in to accept this invitation." }, { status: 401 });

  if (!rateLimit(`community:helper-accept:${context.user.id}`, LIMITS.helperAccept.limit, LIMITS.helperAccept.windowMs).allowed) {
    return NextResponse.json({ error: "Too many invitation attempts. Try again later." }, { status: 429 });
  }

  if (!isHelperInviteToken(token)) {
    return NextResponse.json({ error: "This invitation is no longer available." }, { status: 404 });
  }

  const { data: eventId, error } = await context.supabase.rpc("accept_event_helper_invite", {
    p_token_hash: hashHelperInviteToken(token),
  });

  if (error || !eventId) {
    const mapped = helperFailure(error?.message, "Could not accept the invitation. Please try again.");
    return NextResponse.json({ error: mapped.error }, { status: mapped.status });
  }

  return NextResponse.json({ ok: true, eventId });
}
