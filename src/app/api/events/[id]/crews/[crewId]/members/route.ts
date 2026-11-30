import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { crewFailure } from "@/lib/event/crew-errors";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string; crewId: string }> };
const bodySchema = z.object({
  userId: z.string().uuid(),
  memberType: z.enum(["main", "substitute"]),
});

export async function POST(request: Request, { params }: Context) {
  const { crewId } = await params;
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
  if (!parsed.success) return NextResponse.json({ error: "Choose a member and a crew role." }, { status: 400 });

  const { error } = await supabase.rpc("add_event_crew_member", {
    p_crew_id: crewId,
    p_user_id: parsed.data.userId,
    p_member_type: parsed.data.memberType,
  });
  if (error) {
    const failure = crewFailure(error.message);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}
