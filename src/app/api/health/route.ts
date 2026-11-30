import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createClient();

  if (!supabase) {
    return NextResponse.json(
      { status: "unconfigured", message: "Supabase environment variables are not set." },
      { status: 503 },
    );
  }

  // Use the public settings view: anonymous visitors are granted SELECT on it,
  // while profiles is intentionally not readable by anon before sign-in.
  const { error } = await supabase
    .from("site_settings_public")
    .select("key", { count: "exact", head: true });

  if (error) {
    return NextResponse.json(
      { status: "error", message: "Database health check failed." },
      { status: 502 },
    );
  }

  return NextResponse.json({
    status: "ok",
    database: "supabase",
    rls: "enforced",
  });
}
