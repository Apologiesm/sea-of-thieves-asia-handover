import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/layout/page-header";
import { EventForm } from "@/components/event/EventForm";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Create event" };

export default async function NewEventPage() {
  const supabase = await createClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  if (!user) redirect("/login?next=/events/new");

  let isOwner = false;
  if (supabase) {
    const { data } = await supabase.rpc("is_owner_role");
    isOwner = Boolean(data);
  }

  return (
    <>
      <PageHeader eyebrow="Events" title="Create an event" description={isOwner ? "Guardian events publish immediately." : "Any signed-in Pirate can submit a community event for Staff review."} />
      <Container>
        <div className="max-w-4xl py-12"><EventForm isOwner={isOwner} /></div>
      </Container>
    </>
  );
}
