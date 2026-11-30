import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/m8/auth";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const pinActionSchema = z.object({
  action: z.enum(["pin", "unpin", "approve", "reject", "cancel_request"]),
});

type PinEvent = {
  id: string;
  title: string;
  status: string;
  review_status: string;
  is_featured: boolean | null;
  created_by: string | null;
  pin_request_status: string | null;
  pin_requested_pin: boolean | null;
  pin_requested_by: string | null;
};

/**
 * One endpoint for the whole pin lifecycle:
 * - owner: pin / unpin immediately
 * - author or admin (not owner): request a pin or unpin
 * - owner: approve / reject the pending request
 *
 * The database trigger is the final authority. A non-owner cannot set
 * is_featured even if this route is bypassed.
 */
export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "not_configured" }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  if (!rateLimit(`event:pin:${user.id}`, LIMITS.moderate.limit, LIMITS.moderate.windowMs).allowed) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = pinActionSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "invalid_input" }, { status: 400 });

  const [{ data: isOwner }, { data: isAdmin }] = await Promise.all([
    supabase.rpc("is_owner_role"),
    supabase.rpc("is_admin"),
  ]);

  const { data: eventRow, error: eventError } = await supabase
    .from("events")
    .select(
      "id,title,status,review_status,is_featured,created_by,pin_request_status,pin_requested_pin,pin_requested_by",
    )
    .eq("id", id)
    .maybeSingle();

  if (eventError) return NextResponse.json({ error: eventError.message }, { status: 400 });
  if (!eventRow) return NextResponse.json({ error: "event_not_found" }, { status: 404 });
  const event = eventRow as PinEvent;

  const { action } = parsed.data;
  const now = new Date().toISOString();
  let patch: Record<string, unknown>;
  let auditAction: string;

  if (action === "cancel_request") {
    if (event.pin_request_status !== "pending") {
      return NextResponse.json({ error: "no_pending_pin_request" }, { status: 409 });
    }
    if (!isOwner && event.pin_requested_by !== user.id) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }

    patch = {
      pin_request_status: "none",
      pin_requested_pin: null,
      pin_requested_by: null,
      pin_requested_at: null,
      pin_reviewed_by: null,
      pin_reviewed_at: null,
      updated_at: now,
    };
    auditAction = "event_pin_request_cancelled";
  } else if (action === "approve" || action === "reject") {
    if (!isOwner) return NextResponse.json({ error: "owner_required" }, { status: 403 });
    if (event.pin_request_status !== "pending" || typeof event.pin_requested_pin !== "boolean") {
      return NextResponse.json({ error: "no_pending_pin_request" }, { status: 409 });
    }
    if (action === "approve" && (event.status !== "published" || event.review_status !== "approved")) {
      return NextResponse.json({ error: "event_not_published" }, { status: 409 });
    }

    patch = {
      is_featured: action === "approve" ? event.pin_requested_pin : Boolean(event.is_featured),
      pin_request_status: action === "approve" ? "approved" : "rejected",
      pin_reviewed_by: user.id,
      pin_reviewed_at: now,
      updated_at: now,
    };
    auditAction = action === "approve" ? "event_pin_approved" : "event_pin_rejected";
  } else {
    const desired = action === "pin";

    if (event.review_status !== "approved" || event.status !== "published") {
      return NextResponse.json({ error: "event_not_published" }, { status: 409 });
    }

    if (event.is_featured === desired) {
      return NextResponse.json({ error: desired ? "already_pinned" : "already_unpinned" }, { status: 409 });
    }

    if (isOwner) {
      const resolvingPending = event.pin_request_status === "pending";
      patch = {
        is_featured: desired,
        pin_request_status: resolvingPending
          ? event.pin_requested_pin === desired
            ? "approved"
            : "rejected"
          : "none",
        pin_reviewed_by: resolvingPending ? user.id : null,
        pin_reviewed_at: resolvingPending ? now : null,
        updated_at: now,
      };
      auditAction = desired ? "event_pinned" : "event_unpinned";
    } else {
      if (!isAdmin && event.created_by !== user.id) {
        return NextResponse.json({ error: "forbidden" }, { status: 403 });
      }

      const wasRequested = event.pin_request_status === "pending" && event.pin_requested_pin === desired;
      patch = {
        pin_request_status: wasRequested ? "none" : "pending",
        pin_requested_pin: wasRequested ? null : desired,
        pin_requested_by: wasRequested ? null : user.id,
        pin_requested_at: wasRequested ? null : now,
        pin_reviewed_by: null,
        pin_reviewed_at: null,
        updated_at: now,
      };
      auditAction = wasRequested ? "event_pin_request_cancelled" : "event_pin_requested";
    }
  }

  const { data: updated, error } = await supabase
    .from("events")
    .update(patch)
    .eq("id", id)
    .select(
      "id,is_featured,pin_request_status,pin_requested_pin,pin_requested_by,pin_requested_at,pin_reviewed_by,pin_reviewed_at",
    )
    .maybeSingle();

  if (error) return NextResponse.json({ error: "Pin request could not be saved. Try again." }, { status: 400 });
  if (!updated) return NextResponse.json({ error: "event_not_found" }, { status: 404 });

  // Request/cancel rows are written by the events trigger. Logging them here
  // would duplicate them without adding ownership context; owner pin actions
  // still have no action-specific trigger.
  const triggerAudited = auditAction === "event_pin_requested"
    || auditAction === "event_pin_request_cancelled";
  if (isAdmin && !triggerAudited) {
    await logAudit(supabase, auditAction, "event", id, {
      title: event.title,
      featured: updated.is_featured,
      request_status: updated.pin_request_status,
    }, { durable: true });
  }

  return NextResponse.json({ ok: true, event: updated });
}
