import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/m8/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const context = await requireAdmin();
  if (!context) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const query = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 64);

  // An empty query returns the first page, so the role screen can list people
  // as soon as it opens. Typing narrows the same server-side search.
  const [{ data, error }, { data: isOwner }] = await Promise.all([
    context.supabase.rpc("search_people_for_roles", { p_query: query, p_limit: 50 }),
    context.supabase.rpc("is_owner_role"),
  ]);

  if (error) {
    return NextResponse.json(
      { error: "Could not search profiles. Try a different name or gamertag." },
      { status: 400 },
    );
  }

  return NextResponse.json(
    {
      people: data ?? [],
      viewer: {
        id: context.user.id,
        isOwner: Boolean(isOwner),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
