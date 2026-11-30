import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { crewFailure } from "@/lib/event/crew-errors";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  const { id } = await params;
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "not_configured" }, { status: 503 });

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to search for crew members." }, { status: 401 });
  if (!rateLimit(`crew-search:${user.id}`, LIMITS.crewSearch.limit, LIMITS.crewSearch.windowMs).allowed) {
    return NextResponse.json({ error: "Too many searches. Try again later." }, { status: 429 });
  }

  // Empty means browse: the picker lists the first page on focus, then
  // narrows the same query as the captain types.
  const query = (request.nextUrl.searchParams.get("q") ?? "").trim();

  const { data, error } = await supabase.rpc("search_event_crew_candidates", {
    p_event_id: id,
    p_query: query,
  });
  if (error) {
    const failure = crewFailure(error.message);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
  return NextResponse.json({ candidates: data ?? [] });
}
