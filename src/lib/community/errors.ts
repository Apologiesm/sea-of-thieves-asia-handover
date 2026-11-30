export type CommunityFailure = { error: string; status: number };

/** Map stable database guard messages without exposing raw Postgres text. */
export function helperFailure(
  message: string | undefined,
  fallback: string,
): CommunityFailure {
  const text = message ?? "";

  if (text.includes("helper management permission required")) {
    return { error: "You do not have permission to manage helpers for this event.", status: 403 };
  }
  if (text.includes("registration management permission required")) {
    return { error: "You do not have permission to manage registrations for this event.", status: 403 };
  }
  if (text.includes("exceed the inviter permissions") || text.includes("exceed the manager permissions")) {
    return { error: "You cannot grant a permission you do not hold.", status: 403 };
  }
  if (text.includes("cannot change their own assignment")) {
    return { error: "You cannot change your own helper assignment.", status: 403 };
  }
  if (text.includes("cannot change another manager")) {
    return { error: "Only the event creator or Staff can change another helper manager.", status: 403 };
  }
  if (text.includes("only the creator or Staff can grant manage_helpers")) {
    return { error: "Only the event creator or Staff can grant helper management.", status: 403 };
  }
  if (text.includes("event creator already manages") || text.includes("already a helper")) {
    return { error: "That account already manages this event.", status: 409 };
  }
  if (text.includes("revoked")) {
    return { error: "This invitation has been revoked.", status: 409 };
  }
  if (text.includes("already been used")) {
    return { error: "This invitation has already been used.", status: 409 };
  }
  if (text.includes("expired")) {
    return { error: "This invitation has expired.", status: 409 };
  }
  if (text.includes("not found") || text.includes("no longer active")) {
    return { error: "This invitation is no longer available.", status: 404 };
  }
  if (text.includes("no longer active")) {
    return { error: "This invitation is no longer available.", status: 404 };
  }
  if (text.includes("cannot be changed")) {
    return { error: "This helper assignment cannot be changed that way.", status: 409 };
  }
  if (text.includes("event not found")) {
    return { error: "Event not found.", status: 404 };
  }
  if (text.includes("authentication required")) {
    return { error: "Sign in to continue.", status: 401 };
  }

  return { error: fallback, status: 500 };
}
