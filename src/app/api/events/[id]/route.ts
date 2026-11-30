import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { eventSchema, toEventRow } from "@/lib/event/validation";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { logAudit } from "@/lib/m8/auth";
import { cleanupEventImage } from "@/lib/storage/cleanup";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "not_configured" }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  if (!rateLimit(`event:edit:${user.id}`, LIMITS.eventEdit.limit, LIMITS.eventEdit.windowMs).allowed) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const { data: existing, error: findError } = await supabase
    .from("events")
    .select("id,created_by,review_status,image_url")
    .eq("id", id)
    .maybeSingle();
  if (findError) return NextResponse.json({ error: findError.message }, { status: 400 });
  if (!existing) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const { data: isAdmin } = await supabase.rpc("is_admin");
  const { data: isOwner } = await supabase.rpc("is_owner_role");
  const isAuthor = existing.created_by === user.id;
  if (!isAdmin && !isAuthor) return NextResponse.json({ error: "forbidden" }, { status: 403 });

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

  const next = toEventRow(parsed.data);
  const { status, ...content } = next;
  const { data, error } = await supabase
    .from("events")
    .update({
      ...content,
      ...(isOwner
        ? {
            status: status === "draft" ? "published" : status,
            review_status: "approved",
          }
        : isAdmin
          ? { status }
          : { review_status: "pending" }),
    })
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    if (error.message.includes("registration cannot close after the event starts")) {
      return NextResponse.json({
        error: "Registration must close at or before the event starts.",
      }, { status: 400 });
    }
    if (error.message.includes("registration mode cannot be disabled while registrations exist")) {
      return NextResponse.json({
        error: "This event already has registrations and cannot switch back to RSVP. Keep a registration deadline.",
      }, { status: 409 });
    }
    if (error.message.includes("registration format cannot change while registrations exist")) {
      return NextResponse.json({
        error: "This event already has participants and cannot switch between solo and crew registration.",
      }, { status: 409 });
    }
    if (error.message.includes("main crew size cannot be lower")) {
      return NextResponse.json({
        error: "Main crew size cannot be lower than a crew already registered for this event.",
      }, { status: 409 });
    }
    if (error.message.includes("maximum substitutes cannot be lower")) {
      return NextResponse.json({
        error: "Maximum substitutes cannot be lower than an existing crew roster.",
      }, { status: 409 });
    }
    if (error.message.includes("substitutes cannot be disabled")) {
      return NextResponse.json({
        error: "Existing crews have substitutes. Remove them before disabling substitutes.",
      }, { status: 409 });
    }
    if (error.message.includes("event capacity cannot be lower than active participants")) {
      return NextResponse.json({
        error: "Event capacity cannot be lower than the number of active participants, including substitutes.",
      }, { status: 409 });
    }
    return NextResponse.json({ error: "Event could not be saved. Check the details and try again." }, { status: 400 });
  }
  await logAudit(supabase, "event_updated", "event", data.id, {
    source: "api",
    status: data.status,
    review_status: data.review_status,
  }, { durable: true });

  // If this update replaced an uploaded cover, remove the old object only
  // after the row is committed and only when no other event references it.
  const warning =
    existing.image_url && existing.image_url !== data.image_url
      ? await cleanupEventImage(existing.image_url)
      : null;

  return NextResponse.json({ event: data, ...(warning ? { warning } : {}) });
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "not_configured" }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: event, error: lookupError } = await supabase
    .from("events")
    .select("id,created_by,image_url")
    .eq("id", id)
    .maybeSingle();
  if (lookupError) return NextResponse.json({ error: "Event could not be loaded." }, { status: 400 });
  if (!event) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin && event.created_by !== user.id) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  // Delete the row first, then remove exactly one media object if no other
  // event still references it. A failed row delete leaves the image intact.
  const { error } = await supabase.from("events").delete().eq("id", id);
  if (error) return NextResponse.json({ error: "Event could not be deleted. Try again." }, { status: 400 });

  const warning = await cleanupEventImage(event.image_url);
  return NextResponse.json({ ok: true, ...(warning ? { warning } : {}) });
}
