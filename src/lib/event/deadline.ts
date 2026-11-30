/** A registration window may close at the event start, but not after it. */
export function registrationClosesByStart(
  registrationClosesAt: string | null,
  startsAt: string,
): boolean {
  return (
    !registrationClosesAt
    || new Date(registrationClosesAt).getTime() <= new Date(startsAt).getTime()
  );
}
