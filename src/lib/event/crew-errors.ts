type CrewFailure = { error: string; status: number };

/** Translate database guard messages into stable API responses. */
export function crewFailure(message: string): CrewFailure {
  if (message.includes("authentication required")) {
    return { error: "Sign in to manage a crew.", status: 401 };
  }
  if (message.includes("permission required") || message.includes("captains must withdraw")) {
    return { error: "You do not have permission to manage this crew.", status: 403 };
  }
  if (message.includes("captain cannot be removed") || message.includes("captain cannot")) {
    return { error: "The crew captain cannot be removed or demoted.", status: 403 };
  }
  if (message.includes("not found")) {
    return { error: "Crew or crew member not found.", status: 404 };
  }
  if (message.includes("registration has closed")) {
    return { error: "Registration has closed. Ask an event organizer, Staff member, or authorized helper to correct the crew.", status: 409 };
  }
  if (message.includes("not open")) {
    return { error: "Crew registration is not open for this event.", status: 409 };
  }
  if (message.includes("crew is withdrawn") || message.includes("the crew is withdrawn")) {
    return { error: "This crew is withdrawn. Reinstate it before changing its roster.", status: 409 };
  }
  if (message.includes("waitlist is only available when the event is full")) {
    return { error: "A spot is available. Try reinstating the crew again.", status: 409 };
  }
  if (message.includes("waitlist is only available for capacity-limited events")) {
    return { error: "This event does not use a waitlist.", status: 409 };
  }
  if (message.includes("registered crew cannot move itself to the waitlist")) {
    return { error: "A registered crew cannot move itself to the waitlist. Withdraw the crew first if it cannot attend.", status: 409 };
  }
  if (message.includes("event is full")) {
    return { error: "The event is full. Capacity counts all active crew members, including substitutes.", status: 409 };
  }
  if (message.includes("main crew is full") || message.includes("substitute slots are full") || message.includes("crew is full")) {
    return { error: message, status: 409 };
  }
  if (message.includes("substitutes are not allowed") || message.includes("does not use crew registration")) {
    return { error: message, status: 400 };
  }
  if (message.includes("already registered") || message.includes("already a member") || message.includes("already have a crew")) {
    return { error: message, status: 409 };
  }
  if (message.includes("Sea of Thieves gamertag is required")) {
    return { error: "That player must add a Sea of Thieves gamertag before joining a crew.", status: 409 };
  }
  if (message.includes("visible to signed-in members")) {
    return { error: "That profile is not visible to signed-in members, so it cannot be added to a public roster.", status: 400 };
  }
  if (message.includes("between 1 and 60") || message.includes("search requires") || message.includes("invalid crew member type") || message.includes("member is required")) {
    return { error: message, status: 400 };
  }
  return { error: "Could not update the crew. Please try again.", status: 400 };
}
