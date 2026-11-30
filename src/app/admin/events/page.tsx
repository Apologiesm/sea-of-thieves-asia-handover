import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/layout/page-header";
import { EventReviewQueue } from "@/components/admin/EventReviewQueue";
import { EventPinQueue } from "@/components/admin/EventPinQueue";
import type { EventRecord } from "@/lib/event/types";
import { requireAdmin } from "@/lib/m8/auth";

export const metadata: Metadata = { title: "Event review" };
export const dynamic = "force-dynamic";

export default async function AdminEventsPage() {
  const context = await requireAdmin();
  if (!context) redirect("/admin");
  const [{ data }, { data: isOwnerRole }] = await Promise.all([
    context.supabase
      .from("events")
      .select("*")
      .eq("review_status", "pending")
      .order("created_at", { ascending: true })
      .limit(100),
    context.supabase.rpc("is_owner_role"),
  ]);

  let pinRequests: EventRecord[] = [];
  const requesters: Record<string, string> = {};
  if (isOwnerRole) {
    const { data: pins } = await context.supabase
      .from("events")
      .select("*")
      .eq("pin_request_status", "pending")
      .eq("status", "published")
      .eq("review_status", "approved")
      .order("pin_requested_at", { ascending: true })
      .limit(100);
    pinRequests = (pins ?? []) as EventRecord[];

    const requesterIds = [
      ...new Set(pinRequests.map((event) => event.pin_requested_by).filter(Boolean)),
    ] as string[];
    if (requesterIds.length > 0) {
      const { data: profiles } = await context.supabase
        .from("profiles")
        .select("id,display_name")
        .in("id", requesterIds);
      for (const profile of profiles ?? []) {
        requesters[profile.id] = profile.display_name || "A community member";
      }
    }
  }

  return (
    <>
      <PageHeader eyebrow="Staff area · Events" title="Event review" description="Check community event submissions before they go live." />
      <Container>
        <div className="space-y-10 py-10 sm:py-14">
          {isOwnerRole ? <EventPinQueue events={pinRequests} requesters={requesters} /> : null}
          <EventReviewQueue initialEvents={(data ?? []) as EventRecord[]} currentUserId={context.user.id} isOwner={Boolean(isOwnerRole)} />
        </div>
      </Container>
    </>
  );
}
