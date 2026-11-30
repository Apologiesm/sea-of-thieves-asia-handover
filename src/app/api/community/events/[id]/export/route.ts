import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/m8/auth";
import {
  buildBundleCsv,
  buildRosterWorkbook,
  rosterFilename,
  type EventExportBundle,
} from "@/lib/community/roster-export";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ error: "Roster export is temporarily unavailable." }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to export the roster." }, { status: 401 });

  const { data, error } = await supabase.rpc("get_event_export_bundle", {
    p_event_id: id,
  });

  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes("permission") || message.includes("not authorized") || message.includes("not allowed")) {
      return NextResponse.json({ error: "You do not have permission to export this roster." }, { status: 403 });
    }
    return NextResponse.json({ error: "Could not export the roster." }, { status: 500 });
  }

  if (!data || typeof data !== "object") {
    return NextResponse.json({ error: "Could not export the roster." }, { status: 500 });
  }

  const bundle = data as EventExportBundle;
  if (!bundle.event || !Array.isArray(bundle.rows) || !Array.isArray(bundle.contacts)) {
    return NextResponse.json({ error: "Could not export the roster." }, { status: 500 });
  }

  const format = new URL(request.url).searchParams.get("format") === "csv" ? "csv" : "xlsx";

  try {
    await logAudit(supabase, "event_roster_exported", "event", id, {
      format,
      rows: bundle.rows.length,
      contacts_included: bundle.contacts_allowed && bundle.contacts.length > 0,
    });
  } catch {
    return NextResponse.json(
      { error: "The export could not be recorded. Nothing was downloaded." },
      { status: 500 },
    );
  }

  const filename = rosterFilename(bundle.event.title ?? null, id, format);
  const commonHeaders = {
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };

  if (format === "csv") {
    return new NextResponse("\uFEFF" + buildBundleCsv(bundle), {
      headers: {
        ...commonHeaders,
        "Content-Type": "text/csv; charset=utf-8",
      },
    });
  }

  const workbook = buildRosterWorkbook(bundle);
  return new NextResponse(new Uint8Array(workbook), {
    headers: {
      ...commonHeaders,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    },
  });
}
