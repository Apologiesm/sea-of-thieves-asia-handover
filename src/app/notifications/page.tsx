import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/layout/page-header";
import { NotificationsPanel } from "@/components/notifications/NotificationsPanel";
import { requireUser } from "@/lib/m8/auth";
import type { NotificationRecord } from "@/lib/notifications";

export const metadata: Metadata = {
  title: "Notifications",
  description: "Gallery approvals, event reviews, registration confirmations, waitlist updates, and reminders.",
};

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const context = await requireUser();
  if (!context) redirect("/login?next=/notifications");

  const { data, error } = await context.supabase
    .from("notifications")
    .select("id,event_id,kind,title,body,href,read_at,created_at")
    .eq("user_id", context.user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  const notifications = (data ?? []) as NotificationRecord[];

  return (
    <>
      <PageHeader
        eyebrow="Your account"
        title="Notifications"
        description="Gallery approvals, event review decisions, registration confirmations, waitlist updates, and reminders. Only you can see these notifications; email and Discord details are never included."
      />
      <Container className="py-10">
        {error ? (
          <Card>
            <p role="alert" className="text-sm text-red-300">
              Notifications could not be loaded right now. Refresh the page to try again.
            </p>
          </Card>
        ) : notifications.length === 0 ? (
          <Card>
            <p className="text-sm text-content-muted">
              No notifications yet. Gallery approvals, event review decisions,
              registration confirmations, and waitlist updates will appear here.
            </p>
          </Card>
        ) : (
          <NotificationsPanel initialNotifications={notifications} />
        )}
      </Container>
    </>
  );
}
