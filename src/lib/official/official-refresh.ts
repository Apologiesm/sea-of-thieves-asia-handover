import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { EVENT_SOURCE, syncOfficialEvents } from "@/lib/official/event-sync";

/**
 * The Event Hub has no public realtime API, so "real time" for official events
 * has two honest halves:
 *
 *   1. Live/upcoming state is always calculated against the visitor's clock.
 *   2. The stored source is re-checked in the background when it is stale.
 *
 * This module owns the second half. It never blocks a page render; Next's
 * after() runs the network read once the response has been sent. A short
 * claim in sync_state stops two serverless instances from refreshing together.
 */
export const OFFICIAL_REFRESH_INTERVAL_MS = 10 * 60 * 1000;

function isFresh(lastAttemptAt: string | null, now: Date): boolean {
  if (!lastAttemptAt) return false;
  const last = Date.parse(lastAttemptAt);
  return Number.isFinite(last) && now.getTime() - last < OFFICIAL_REFRESH_INTERVAL_MS;
}

/**
 * Take a short lease on the next refresh. The conditional update is the lock:
 * if another request moved last_attempt_at first, this request writes nothing
 * and leaves the work to the winner.
 */
async function claimRefresh(now: Date): Promise<boolean> {
  const admin = createAdminClient();
  if (!admin) return false;

  const { data: current, error: readError } = await admin
    .from("sync_state")
    .select("last_attempt_at")
    .eq("source", EVENT_SOURCE)
    .maybeSingle();
  if (readError) return false;

  if (!current) {
    const { error } = await admin.from("sync_state").insert({
      source: EVENT_SOURCE,
      last_attempt_at: now.toISOString(),
      updated_at: now.toISOString(),
    });
    // A concurrent insert has already claimed the row.
    return !error;
  }

  if (isFresh(current.last_attempt_at as string | null, now)) return false;

  let update = admin
    .from("sync_state")
    .update({ last_attempt_at: now.toISOString(), updated_at: now.toISOString() })
    .eq("source", EVENT_SOURCE);
  update = current.last_attempt_at
    ? update.eq("last_attempt_at", current.last_attempt_at)
    : update.is("last_attempt_at", null);

  const { data, error } = await update.select("source");
  return !error && (data?.length ?? 0) > 0;
}

/**
 * Queue a refresh when the source is older than the refresh interval.
 * Returns true when work was queued, so the UI can say "checking" instead of
 * pretending the data was just verified.
 */
export function requestOfficialRefreshIfStale(
  lastAttemptAt: string | null,
  now: Date,
): boolean {
  if (isFresh(lastAttemptAt, now)) return false;

  try {
    after(async () => {
      try {
        const claimedAt = new Date();
        if (!(await claimRefresh(claimedAt))) return;
        await syncOfficialEvents({ now: claimedAt });
      } catch (error) {
        console.error("official event refresh failed", error);
      }
    });
    return true;
  } catch (error) {
    // after() is unavailable outside a request (scripts, tests). The stored
    // schedule is still correct; it simply is not refreshed from this call.
    console.error("official event refresh could not be queued", error);
    return false;
  }
}
