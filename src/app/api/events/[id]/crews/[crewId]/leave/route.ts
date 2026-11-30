import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { crewFailure } from "@/lib/event/crew-errors";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string; crewId: string }> };

export async function POST(_request: Request, { params }: Context) {
  const { crewId } = await params;
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "not_configured" }, { status: 503 });

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to leave a crew." }, { status: 401 });
  if (!rateLimit(`crew:${user.id}`, LIMITS.crewMutation.limit, LIMITS.crewMutation.windowMs).allowed) {
    return NextResponse.json({ error: "Too many crew changes. Try again later." }, { status: 429 });
  }

  const { error } = await supabase.rpc("withdraw_my_crew_membership", { p_crew_id: crewId });
  if (error) {
    const failure = crewFailure(error.message);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
  return NextResponse.json({ ok: true });
}
