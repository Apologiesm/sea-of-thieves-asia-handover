export type RegistrationFailure = { error: string; status: number };

/** Translate stable database trigger messages without leaking raw Postgres text. */
export function registrationFailure(
  message: string | undefined,
  code: string | undefined,
  fallback: string,
): RegistrationFailure {
  const text = message ?? "";

  if (text.includes("Sea of Thieves gamertag is required")) {
    return {
      error: "Add a Sea of Thieves gamertag in your profile settings before registering.",
      status: 409,
    };
  }
  if (text.includes("already registered with a crew")) {
    return { error: "You are already registered in a crew for this event.", status: 409 };
  }
  if (code === "23505" || text.includes("already registered")) {
    return { error: "You are already registered for this event.", status: 409 };
  }
  if (text.includes("this event uses crew registration")) {
    return { error: "This event uses crew registration. Register or join a crew instead.", status: 409 };
  }
  if (text.includes("waitlist is only available when the event is full")) {
    return { error: "A spot is available. Try registering again.", status: 409 };
  }
  if (text.includes("waitlist is only available for capacity-limited events")) {
    return { error: "This event does not use a waitlist.", status: 409 };
  }
  if (text.includes("a solo waitlist is not available for a crew event")) {
    return { error: "This event uses crew registration. Register or join a crew instead.", status: 409 };
  }
  if (text.includes("event is full")) {
    return { error: "This event is full.", status: 409 };
  }
  if (text.includes("registration changes are closed")) {
    return { error: "Registration changes are closed.", status: 409 };
  }
  if (text.includes("registration has closed")) {
    return { error: "Registration has closed.", status: 409 };
  }
  if (text.includes("registration is not open for this event")) {
    return { error: "Registration is not open for this event.", status: 409 };
  }
  if (text.includes("registration does not belong to caller")) {
    return { error: "This registration is not yours to change.", status: 403 };
  }
  if (text.includes("authentication required")) {
    return { error: "Sign in to manage your registration.", status: 401 };
  }

  return { error: fallback, status: 500 };
}
