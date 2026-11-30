import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { crewFailure } from "@/lib/event/crew-errors";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string; crewId: string; userId: string }> };
const bodySchema = z.union([
  z.object({ memberType: z.enum(["main", "substitute"]) }),
  z.object({ checkedIn: z.boolean() }),
]);

export async function PATCH(request: Request, { params }: Context) {
  const { crewId, userId: memberId } = await params;
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "not_configured" }, { status: 503 });

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to manage a crew." }, { status: 401 });
  if (!rateLimit(`crew:${user.id}`, LIMITS.crewMutation.limit, LIMITS.crewMutation.windowMs).allowed) {
    return NextResponse.json({ error: "Too many crew changes. Try again later." }, { status: 429 });
  }

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid_json" }, { status: 400 }); }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid crew member change." }, { status: 400 });

  const { error } = "memberType" in parsed.data
    ? await supabase.rpc("set_event_crew_member_type", {
        p_crew_id: crewId,
        p_user_id: memberId,
        p_member_type: parsed.data.memberType,
      })
    : await supabase.rpc("set_event_crew_member_checkin", {
        p_crew_id: crewId,
        p_user_id: memberId,
        p_checked_in: parsed.data.checkedIn,
      });
  if (error) {
    const failure = crewFailure(error.message);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, { params }: Context) {
  const { crewId, userId: memberId } = await params;
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "not_configured" }, { status: 503 });

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to manage a crew." }, { status: 401 });
  if (!rateLimit(`crew:${user.id}`, LIMITS.crewMutation.limit, LIMITS.crewMutation.windowMs).allowed) {
    return NextResponse.json({ error: "Too many crew changes. Try again later." }, { status: 429 });
  }

  const { error } = await supabase.rpc("remove_event_crew_member", {
    p_crew_id: crewId,
    p_user_id: memberId,
  });
  if (error) {
    const failure = crewFailure(error.message);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
  return NextResponse.json({ ok: true });
}
