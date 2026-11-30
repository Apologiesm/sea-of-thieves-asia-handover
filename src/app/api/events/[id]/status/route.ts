import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { eventStatusSchema } from "@/lib/event/validation";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "not_configured" }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  if (!rateLimit(`event:status:${user.id}`, LIMITS.moderate.limit, LIMITS.moderate.windowMs).allowed) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = eventStatusSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "invalid_input" }, { status: 400 });

  const { data, error } = await supabase
    .from("events")
    .update({ status: parsed.data.status, updated_at: new Date().toISOString() })
    .eq("review_status", "approved")
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) return NextResponse.json({ error: "Event status could not be changed. Try again." }, { status: 400 });
  if (!data) return NextResponse.json({ error: "approved_event_not_found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
