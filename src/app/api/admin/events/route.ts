import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, logAudit } from "@/lib/m8/auth";
import { getSiteUrl } from "@/lib/env";
import { eventCoverKind } from "@/lib/event/media";
import { postToDiscord, discordTimestamp } from "@/lib/discord/notify";

export const dynamic = "force-dynamic";

const decisionSchema = z.object({
  eventId: z.string().uuid(),
  reviewStatus: z.enum(["approved", "rejected"]),
});

export async function GET() {
  const context = await requireAdmin();
  if (!context) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { data, error } = await context.supabase
    .from("events")
    .select("*")
    .eq("review_status", "pending")
    .order("created_at", { ascending: true })
    .limit(100);
  if (error) return NextResponse.json({ error: "Event review queue could not be loaded." }, { status: 400 });
  return NextResponse.json({ events: data ?? [] });
}

export async function POST(request: Request) {
  const context = await requireAdmin();
  if (!context) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { data: isOwner } = await context.supabase.rpc("is_owner_role");
  const parsed = decisionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  const { data: target, error: targetError } = await context.supabase
    .from("events")
    .select("created_by")
    .eq("id", parsed.data.eventId)
    .maybeSingle();

  if (targetError) return NextResponse.json({ error: "Could not load that event." }, { status: 400 });
  if (!target) return NextResponse.json({ error: "pending_event_not_found" }, { status: 404 });
  if (target.created_by === context.user.id && !isOwner) {
    return NextResponse.json({ error: "cannot_review_own_event" }, { status: 403 });
  }

  const { data: event, error: updateError } = await context.supabase
    .from("events")
    .update({
      review_status: parsed.data.reviewStatus,
      status: parsed.data.reviewStatus === "approved" ? "published" : "draft",
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.eventId)
    .eq("review_status", "pending")
    .select("*")
    .maybeSingle();

  if (updateError) return NextResponse.json({ error: "Review decision could not be saved. Try again." }, { status: 400 });
  if (!event) return NextResponse.json({ error: "pending_event_not_found" }, { status: 404 });

  await logAudit(context.supabase, `event_${parsed.data.reviewStatus}`, "event", event.id, {
    title: event.title,
    reviewStatus: parsed.data.reviewStatus,
  }, { durable: true });

  if (parsed.data.reviewStatus === "approved" && event.starts_at) {
    await postToDiscord({
      title: event.title,
      description: event.description?.slice(0, 400) ?? undefined,
      url: `${getSiteUrl()}/events/${event.id}`,
      image:
        eventCoverKind(event.image_url) === "image" && event.image_url
          ? { url: event.image_url }
          : undefined,
      timestamp: event.starts_at,
      fields: [
        { name: "Sets sail", value: discordTimestamp(event.starts_at), inline: true },
        ...(event.region ? [{ name: "Region", value: event.region, inline: true }] : []),
        ...(event.platform ? [{ name: "Platform", value: event.platform, inline: true }] : []),
      ],
    });
  }

  return NextResponse.json({ event });
}
