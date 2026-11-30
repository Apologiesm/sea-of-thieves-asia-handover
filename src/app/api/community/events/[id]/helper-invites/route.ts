import { NextResponse } from "next/server";
import { requireUser } from "@/lib/m8/auth";
import { requireEventPermission } from "@/lib/community/access";
import { canGrantPermissions } from "@/lib/community/permissions";
import { createHelperInviteSchema } from "@/lib/community/validation";
import { createHelperInviteToken, hashHelperInviteToken, helperInviteExpiry, helperInviteUrl } from "@/lib/community/invites";
import { helperFailure } from "@/lib/community/errors";
import { getSiteUrl } from "@/lib/env";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  const context = await requireUser();
  if (!context) return NextResponse.json({ error: "Sign in to manage helpers." }, { status: 401 });

  if (!rateLimit(`community:helper-invite:${context.user.id}`, LIMITS.helperInvite.limit, LIMITS.helperInvite.windowMs).allowed) {
    return NextResponse.json({ error: "Too many helper invitations. Try again later." }, { status: 429 });
  }

  const access = await requireEventPermission(context.supabase, context.user.id, id, "manage_helpers");
  if (!access) return NextResponse.json({ error: "You do not have permission to manage helpers for this event." }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invitation request was not valid JSON." }, { status: 400 });
  }

  const parsed = createHelperInviteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Choose at least one permission." }, { status: 400 });
  }

  const privileged = access.access.is_creator || access.access.is_staff;
  if (!canGrantPermissions({
    isOrganizer: privileged,
    actorPermissions: access.access.permissions,
    nextPermissions: parsed.data.permissions,
  })) {
    return NextResponse.json({ error: "You cannot grant a permission you do not hold." }, { status: 403 });
  }

  const rawToken = createHelperInviteToken();
  const tokenHash = hashHelperInviteToken(rawToken);
  const expiresAt = helperInviteExpiry();

  const { data: inviteId, error } = await context.supabase.rpc("create_event_helper_invite", {
    p_event_id: id,
    p_token_hash: tokenHash,
    p_permissions: parsed.data.permissions,
    p_expires_at: expiresAt.toISOString(),
  });

  if (error || !inviteId) {
    const mapped = helperFailure(error?.message, "Could not create the invitation. Please try again.");
    return NextResponse.json({ error: mapped.error }, { status: mapped.status });
  }

  return NextResponse.json(
    {
      invite: {
        id: inviteId,
        url: helperInviteUrl(getSiteUrl(), rawToken),
        expiresAt: expiresAt.toISOString(),
        permissions: parsed.data.permissions,
      },
    },
    { status: 201 },
  );
}
