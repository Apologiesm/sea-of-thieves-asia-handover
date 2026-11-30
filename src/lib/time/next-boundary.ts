/** The nearest future timestamp from a list, or null when none remains. */
export function nextBoundaryMs(
  timestamps: Array<string | null | undefined>,
  now: number,
): number | null {
  let next: number | null = null;
  for (const value of timestamps) {
    if (!value) continue;
    const time = Date.parse(value);
    if (!Number.isFinite(time) || time <= now) continue;
    if (next === null || time < next) next = time;
  }
  return next;
}
