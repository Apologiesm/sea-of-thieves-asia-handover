export type NotificationKind =
  | "registration_confirmed"
  | "registration_cancelled"
  | "waitlist_joined"
  | "waitlist_promoted"
  | "crew_confirmed"
  | "crew_waitlisted"
  | "crew_promoted"
  | "deadline_reminder"
  | "event_start_reminder"
  | "event_submitted"
  | "event_review_request"
  | "event_approved"
  | "event_rejected"
  | "gallery_approved";

export type NotificationRecord = {
  id: string;
  event_id: string | null;
  kind: NotificationKind;
  title: string;
  body: string;
  href: string | null;
  read_at: string | null;
  created_at: string;
};

export function notificationKindLabel(kind: NotificationKind): string {
  switch (kind) {
    case "registration_confirmed":
    case "crew_confirmed":
      return "Confirmed";
    case "waitlist_joined":
    case "crew_waitlisted":
      return "Waitlist";
    case "waitlist_promoted":
    case "crew_promoted":
      return "Spot opened";
    case "deadline_reminder":
      return "Deadline";
    case "event_start_reminder":
      return "Starting soon";
    case "registration_cancelled":
      return "Cancelled";
    case "event_submitted":
      return "Submitted";
    case "event_review_request":
      return "Review requested";
    case "event_approved":
    case "gallery_approved":
      return "Approved";
    case "event_rejected":
      return "Not approved";
  }
}
