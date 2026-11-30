import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { crewFailure } from "@/lib/event/crew-errors";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string; crewId: string }> };
const bodySchema = z.union([
  z.object({ name: z.string().trim().min(1).max(60) }),
  z.object({ status: z.enum(["registered", "waitlisted", "cancelled"]) }),
]);

export async function PATCH(request: Request, { params }: Context) {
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
  if (!parsed.success) return NextResponse.json({ error: "Invalid crew change." }, { status: 400 });

  if ("name" in parsed.data) {
    const { error } = await supabase.rpc("update_event_crew", {
      p_crew_id: crewId,
      p_name: parsed.data.name,
    });
    if (error) {
      const failure = crewFailure(error.message);
      return NextResponse.json({ error: failure.error }, { status: failure.status });
    }
    return NextResponse.json({ ok: true });
  }

  let result = await supabase.rpc("set_event_crew_status", {
    p_crew_id: crewId,
    p_status: parsed.data.status,
  });
  let resolvedStatus = parsed.data.status;

  // Reinstating a withdrawn crew into a full event should join the waitlist
  // instead of failing. Only retry this exact capacity failure.
  if (
    result.error
    && parsed.data.status === "registered"
    && result.error.message.includes("event is full")
  ) {
    const retry = await supabase.rpc("set_event_crew_status", {
      p_crew_id: crewId,
      p_status: "waitlisted",
    });
    if (!retry.error) {
      result = retry;
      resolvedStatus = "waitlisted";
    }
  }

  if (result.error) {
    const failure = crewFailure(result.error.message);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
  return NextResponse.json({ ok: true, status: resolvedStatus });
}
