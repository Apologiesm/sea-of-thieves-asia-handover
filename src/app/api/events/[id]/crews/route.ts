import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { crewFailure } from "@/lib/event/crew-errors";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const bodySchema = z.object({ name: z.string().trim().min(1).max(60) });

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "not_configured" }, { status: 503 });

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to register a crew." }, { status: 401 });
  if (!rateLimit(`crew:${user.id}`, LIMITS.crewMutation.limit, LIMITS.crewMutation.windowMs).allowed) {
    return NextResponse.json({ error: "Too many crew changes. Try again later." }, { status: 429 });
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("sot_gamertag")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    return NextResponse.json({ error: "Could not check your profile. Please try again." }, { status: 500 });
  }
  if (!profile?.sot_gamertag) {
    return NextResponse.json(
      { error: "Add a Sea of Thieves gamertag in your profile settings before registering a crew." },
      { status: 409 },
    );
  }

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid_json" }, { status: 400 }); }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Crew name must be between 1 and 60 characters." }, { status: 400 });

  const { data, error } = await supabase.rpc("create_event_crew", {
    p_event_id: id,
    p_name: parsed.data.name,
  });
  if (error) {
    const failure = crewFailure(error.message);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
  return NextResponse.json({ crewId: data }, { status: 201 });
}
