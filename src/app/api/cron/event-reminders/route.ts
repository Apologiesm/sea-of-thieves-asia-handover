import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Queues 24-hour registration-deadline and event-start reminders.
 * Deduplicated in the database by event, user, and reminder kind.
 *
 * Auth: Authorization: Bearer $CRON_SECRET.
 */
async function run(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }

  const { data, error } = await admin.rpc("queue_event_reminders", {});
  if (error) {
    return NextResponse.json({ error: "reminder_queue_failed" }, { status: 500 });
  }

  return NextResponse.json({ ok: true, queued: data ?? 0 });
}

export const GET = run;
export const POST = run;
