import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/layout/page-header";
import { EventDeleteButton } from "@/components/event/EventDeleteButton";
import { EventForm } from "@/components/event/EventForm";
import { getEvent } from "@/lib/event/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Edit event" };

export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = await getEvent(id, true);
  if (!event) notFound();

  const supabase = await createClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  if (!user) redirect("/login");

  let isAdmin = false;
  let isOwner = false;
  if (supabase) {
    const [{ data: admin }, { data: owner }] = await Promise.all([
      supabase.rpc("is_admin"),
      supabase.rpc("is_owner_role"),
    ]);
    isAdmin = Boolean(admin);
    isOwner = Boolean(owner);
  }
  if (!isAdmin && event.created_by !== user.id) redirect(`/events/${id}`);

  return (
    <>
      <PageHeader eyebrow="Events" title="Edit event" description="Changes are validated and authorized on the server." />
      <Container>
        <div className="max-w-4xl py-12">
          <EventForm event={event} isOwner={isOwner} />
          {isAdmin ? (
            <div className="event-danger">
              <div>
                <p className="event-danger__eyebrow">OWNER / ADMIN</p>
                <p className="event-danger__copy">Delete this event permanently. RSVPs and related data go with it.</p>
              </div>
              <EventDeleteButton eventId={event.id} eventTitle={event.title} redirectTo="/events/manage" />
            </div>
          ) : null}
        </div>
      </Container>
    </>
  );
}
