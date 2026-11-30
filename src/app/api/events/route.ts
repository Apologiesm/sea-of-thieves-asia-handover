import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { listEvents } from "@/lib/event/queries";
import { eventFiltersSchema, eventSchema, toEventRow } from "@/lib/event/validation";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { getSiteUrl } from "@/lib/env";
import { postToDiscord, discordTimestamp } from "@/lib/discord/notify";
import { getKillSwitches } from "@/lib/site/layout";
import { eventCoverKind } from "@/lib/event/media";
import { logAudit } from "@/lib/m8/auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const params = Object.fromEntries(request.nextUrl.searchParams.entries());
  const parsed = eventFiltersSchema.safeParse(params);
  if (!parsed.success) return NextResponse.json({ error: "invalid_filters" }, { status: 400 });
  return NextResponse.json({ events: await listEvents(parsed.data) });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "not_configured" }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const switches = await getKillSwitches();
  if (switches.maintenanceMode) {
    return NextResponse.json({ error: "maintenance_mode" }, { status: 503 });
  }

  if (!rateLimit(`event:create:${user.id}`, LIMITS.eventCreate.limit, LIMITS.eventCreate.windowMs).allowed) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = eventSchema.safeParse(body);
  if (!parsed.success) {
    const settingsIssue = parsed.error.issues.find((issue) =>
      ["registrationClosesAt", "registrationFormat", "crewMainSize", "crewMaxSubstitutes", "maxAttendees"]
        .includes(String(issue.path[0])),
    );
    if (settingsIssue) return NextResponse.json({ error: settingsIssue.message }, { status: 400 });
    return NextResponse.json({ error: "invalid_input", details: parsed.error.flatten() }, { status: 400 });
  }

  const { data: isOwner } = await supabase.rpc("is_owner_role");

  const base = parsed.data.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  const slug = `${base || "event"}-${crypto.randomUUID().slice(0, 8)}`;

  const { data, error } = await supabase
    .from("events")
    .insert({
      ...toEventRow(parsed.data, slug),
      status: isOwner ? "published" : "draft",
      created_by: user.id,
      review_status: isOwner ? "approved" : "pending",
    })
    .select("*")
    .single();

  if (error) {
    if (error.message.includes("registration cannot close after the event starts")) {
      return NextResponse.json({
        error: "Registration must close at or before the event starts.",
      }, { status: 400 });
    }
    return NextResponse.json({ error: "Event could not be saved. Check the details and try again." }, { status: 400 });
  }
  await logAudit(supabase, "event_created", "event", data.id, {
    source: "api",
    review_status: data.review_status,
  }, { durable: true });
  if (data.status === "published" && data.review_status === "approved" && data.starts_at) {
    await postToDiscord({
      title: data.title,
      description: data.description?.slice(0, 400) ?? undefined,
      url: `${getSiteUrl()}/events/${data.id}`,
      image:
        eventCoverKind(data.image_url) === "image" && data.image_url
          ? { url: data.image_url }
          : undefined,
      timestamp: data.starts_at,
      fields: [
        { name: "Sets sail", value: discordTimestamp(data.starts_at), inline: true },
        ...(data.region ? [{ name: "Region", value: data.region, inline: true }] : []),
        ...(data.platform ? [{ name: "Platform", value: data.platform, inline: true }] : []),
      ],
    });
  }
  return NextResponse.json({ event: data }, { status: 201 });
}
