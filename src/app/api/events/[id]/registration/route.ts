import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { eventRegistrationActionSchema } from "@/lib/event/validation";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { registrationFailure } from "@/lib/event/registration-errors";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

function invalidInput() {
  return NextResponse.json({ error: "Registration request was invalid." }, { status: 400 });
}

async function parseAction(request: Request, expected: "registered" | "cancelled") {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { error: NextResponse.json({ error: "Registration request was not valid JSON." }, { status: 400 }) };
  }

  const parsed = eventRegistrationActionSchema.safeParse(body);
  if (!parsed.success || parsed.data.status !== expected) return { error: invalidInput() };
  return { data: parsed.data };
}

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ error: "Registration is temporarily unavailable." }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to register for this event." }, { status: 401 });

  if (!rateLimit(`event:registration:${user.id}`, LIMITS.registration.limit, LIMITS.registration.windowMs).allowed) {
    return NextResponse.json({ error: "Too many registration changes. Try again later." }, { status: 429 });
  }

  const parsed = await parseAction(request, "registered");
  if (parsed.error) return parsed.error;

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
      { error: "Add a Sea of Thieves gamertag in your profile settings before registering." },
      { status: 409 },
    );
  }

  // The RPC chooses registered vs. waitlisted while holding the event row
  // lock, so two simultaneous requests cannot both claim the last spot.
  const { data: status, error } = await supabase.rpc("register_for_event", {
    p_event_id: id,
  });

  if (error) {
    const mapped = registrationFailure(
      error.message,
      error.code,
      "Could not register for this event. Please try again.",
    );
    return NextResponse.json({ error: mapped.error }, { status: mapped.status });
  }

  return NextResponse.json({ ok: true, status });
}

export async function DELETE(request: Request, { params }: Context) {
  const { id } = await params;
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ error: "Registration is temporarily unavailable." }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to manage your registration." }, { status: 401 });

  if (!rateLimit(`event:registration:${user.id}`, LIMITS.registration.limit, LIMITS.registration.windowMs).allowed) {
    return NextResponse.json({ error: "Too many registration changes. Try again later." }, { status: 429 });
  }

  const parsed = await parseAction(request, "cancelled");
  if (parsed.error) return parsed.error;

  // Withdrawal is a status change, never a row delete. The 0054 guard keeps
  // the row and enforces the member deadline.
  const { data, error } = await supabase
    .from("event_registrations")
    .update({ status: "cancelled" })
    .eq("event_id", id)
    .eq("user_id", user.id)
    .select("event_id")
    .maybeSingle();

  if (error) {
    const mapped = registrationFailure(
      error.message,
      error.code,
      "Could not cancel your registration. Please try again.",
    );
    return NextResponse.json({ error: mapped.error }, { status: mapped.status });
  }
  if (!data) {
    return NextResponse.json({ error: "You are not registered for this event." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, status: "cancelled" });
}
