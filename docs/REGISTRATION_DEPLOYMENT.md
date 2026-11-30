# Registration experience deployment report

Status: implemented and verified locally on 2026-11-28. The production rollout was completed on 2026-11-30: migrations `0065`–`0087` were applied and the app was deployed to Vercel. This document records the local verification and rollout checklist; the full hosted account-flow smoke test remains manual.

Date: 2026-11-28

## What changed

### Player identity and privacy

- A Sea of Thieves gamertag is stored on the player profile. It remains optional while browsing but is required before solo registration, crew creation, or waitlist entry.
- The database enforces the gamertag requirement as well as the UI and API, so a direct RPC call cannot bypass it.
- Public event rosters expose only display name, gamertag, opt-in avatar, registration status, crew name, and crew role. Email, Discord identity, region, platform, streaming links, and other private profile details are not part of the roster contract.
- Organizers with `manage_registrations` can export an organizer workbook (`.xlsx`) and a secondary roster CSV. Every download includes display name, gamertag, crew, role, status, and check-in time. Only the event creator or Staff/Guardian receives the separate Contact details sheet, which contains verified email, Discord username, region, platform, preferred language, status, and crew. Discord IDs, phone numbers, addresses, and payment data are never exported.

### Registration, waitlist, and confirmation

- Solo registration is atomic through `public.register_for_event(uuid)`. The event row is locked while the active participant count is checked, so two requests cannot both take the last spot.
- A capacity-limited event that is full places the player on the waitlist instead of rejecting the registration.
- A crew event that is full places the whole crew on the waitlist. A waitlisted crew can still add, remove, or change members without consuming capacity.
- Waitlisted rows and crews are excluded from capacity counts and from public rosters.
- FIFO promotion runs automatically when a solo registration or crew withdraws, a crew member leaves, or capacity increases. A whole crew is promoted only when the entire crew fits.
- Promotion stops after the registration deadline. Leaving the waitlist remains allowed after the deadline.
- Organizers can promote or remove waitlisted entries from the event workspace.
- The event page shows an immediate confirmation panel for registered and waitlisted players, with the notification link and reminder expectations.

### Notifications and reminders

- Registration, cancellation, waitlist join, waitlist promotion, crew confirmation, crew waitlist, and crew promotion events write private in-app notifications.
- The website shows notifications at `/notifications`; the profile avatar shows a small dot when anything is unread, and the account menu links to the inbox. Mark one or all notifications read from the inbox.
- RLS limits reads and read-state updates to the recipient. A trigger prevents a user from rewriting the recipient, title, body, link, kind, or timestamps.
- A daily cron at 09:00 UTC queues deadline and event-start reminders for the next 24 hours. A unique dedupe key per event, member, and kind makes the job idempotent.
- Event submission, Staff review request, approval, and rejection notifications are written by a database trigger. They go only to the submitter and eligible Staff/Guardian reviewers; Partners do not receive event review requests.
- Gallery link approval writes one private notification to the uploader. Editing an already-approved item or approving it again does not duplicate it.
- Notification text is display-safe. Email addresses and Discord IDs never enter notification rows.

### Organizer export

- `GET /api/community/events/[id]/export` checks authentication and calls the permission-checked `get_event_export_bundle` function. Accounts without `manage_registrations` for that event receive 403.
- The default response is an `.xlsx` workbook with Event summary, Solo registrations, Crew registrations, and Waitlist sheets; Contact details is added only for the event creator or Staff/Guardian. `?format=csv` returns the roster CSV as a secondary format.
- The workbook is emitted by a small OOXML writer with frozen headers, column widths, autofilters, and inline-string text cells, so formula-like names stay inert. It uses stored ZIP entries and no spreadsheet dependency.
- CSV output uses UTF-8 with a BOM, CRLF line endings, escaped fields, and spreadsheet formula-injection protection.
- The route writes the `event_roster_exported` audit entry before returning the file and refuses the download if that audit cannot be recorded.

## Files of record

### Migrations

| Migration | Purpose |
|---|---|
| `0065_player_profile_identity.sql` | Gamertag, avatar visibility, private profile table and write RPC |
| `0066_event_public_rosters.sql` | Safe public roster RPC |
| `0067_discord_memberships.sql` | Discord membership records (part of the local unhosted set, not a registration feature) |
| `0068_owner_event_autopublish.sql` | Guardian event publish rules and self-review block |
| `0069_registration_waitlist_status.sql` | `waitlisted` registration status |
| `0070_registration_notifications.sql` | Notification table, RLS, triggers, reminder queue |
| `0071_registration_waitlist.sql` | FIFO waitlist, promotion triggers, crew waitlisting |
| `0072_registration_experience.sql` | Atomic registration RPC and permission-checked export RPC |
| `0073_waitlist_gamertag.sql` | Gamertag required for waitlist rows as well as registered rows |
| `0074_waitlist_crew_member_operations.sql` | Waitlisted crews can add and change members |
| `0075_account_deletion_guard.sql` | Account deletion guard (part of the local unhosted set, not a registration feature) |
| `0076_event_regions.sql` | Canonical seven event regions and legacy value cleanup |
| `0077_event_review_notifications.sql` | Event submission, review request, approval, and rejection notifications |
| `0078_roster_gamertag_search.sql` | Roster search returns gamertag without private fields |
| `0079_crew_candidate_gamertag.sql` | Crew candidate search matches and returns gamertag |
| `0080_people_role_search.sql` | Staff/Guardian role search by display name, Discord username, gamertag, and owner-only exact Discord ID |
| `0081_event_export_bundle.sql` | Organizer workbook/CSV bundle with creator/Staff-only contacts |
| `0082_export_audit_helpers.sql` | Allow the permission-checked export audit action |
| `0083_guard_race_and_orphan_review.sql` | Serialize concurrent last-owner deletion and skip NULL-creator review receipts |
| `0084_gallery_approval_notifications.sql` | Notify a gallery uploader once when Staff approves the item |
| `0085_people_search_browse.sql` | People pickers browse the first 50 profiles alphabetically before typing |
| `0086_crew_roster_identity_visibility.sql` | Crew add no longer depends on the retired profile visibility flag, matching the public roster identity contract |
| `0087_discord_membership_guild_visibility.sql` | Authenticated members can read the guild id so stale membership from another server cannot unlock the site |

### Application surfaces

- `src/app/api/events/[id]/registration/route.ts`
- `src/app/api/events/[id]/crews/route.ts`
- `src/app/api/events/[id]/crews/[crewId]/route.ts`
- `src/app/api/notifications/route.ts`
- `src/app/api/community/events/[id]/export/route.ts`
- `src/app/api/cron/event-reminders/route.ts`
- `src/app/notifications/page.tsx`
- `src/components/notifications/NotificationsPanel.tsx`
- `src/components/event/RegistrationControl.tsx`
- `src/components/event/CrewRegistrationPanel.tsx`
- `src/components/event/PublicEventRoster.tsx`
- `src/components/community/EventRosterPanel.tsx`
- `src/components/community/CrewRosterPanel.tsx`
- `src/lib/community/roster-export.ts`
- `src/lib/community/xlsx.ts`
- `src/lib/notifications.ts`
- `src/components/layout/site-header.tsx`
- `vercel.json`

## Verification

| Check | Result |
|---|---|
| `npm test` | 110 tests passed across 20 files |
| `npx supabase db test` | 20 files, 340 tests passed after a clean `supabase db reset` |
| `npm run typecheck` | Passed |
| `npm run lint` | Passed with 3 existing `<img>` performance warnings and 0 errors |
| `npm run build` | Passed; production routes include `/notifications`, `/api/community/events/[id]/export`, and `/api/cron/event-reminders` |

Database coverage includes FIFO solo promotion, whole-crew promotion, waitlisted crew member changes, gamertag enforcement for waitlists, notification ownership and read-state protection, event review recipient selection (including an event whose creator was deleted), reminder deduplication, organizer/helper export permissions, contact privacy, durable export audit, and last-owner deletion protection, and gallery approval notifications.

## Deployment steps (rollout completed 2026-11-30)

The production rollout was performed on 2026-11-30 after a schema and data backup. The account-level smoke test in step 6 and the cron/rollback checks remain outstanding.

1. Freeze content changes and back up the hosted database.
2. Confirm the hosted migration list reaches `0087`. It did on 2026-11-30. The `0065`–`0087` set covers profile identity, public rosters, Discord membership, waitlist and notification behavior, region and review notifications, people search, exports, account-deletion safety, gallery approval notices, the crew roster identity fix, and Discord membership guild visibility.
3. Review the migration diff and the application diff in CI.
4. Hosted migrations were applied with `npx supabase db push` after the backup.
5. Both Vercel cron entries are registered; keep `CRON_SECRET` set. Vercel Hobby allows daily schedules only.
6. Still to smoke-test with two accounts on a capacity-one event:
   - first account registers and receives a confirmation;
   - second account joins the waitlist;
   - first account withdraws and the second is promoted;
   - both see the correct notification;
   - organizer exports the `.xlsx` workbook and confirms the Contact details sheet is present for the creator, absent for a Helper, and contains no Discord ID, phone number, address, or payment data;
   - organizer exports the secondary CSV and confirms it contains roster columns only;
   - the avatar shows a small unread dot, the account menu opens Notifications, and Mark all as read clears the dot;
   - signed-out visitors see gamertags on the public roster and no waitlisted entry.
7. Trigger `/api/cron/event-reminders` manually with the bearer secret and confirm the response is idempotent on a second call.
8. Monitor errors, notification volume, and export access after release.

## Rollback

- Vercel: promote the previous deployment.
- Database: restore the pre-deployment backup. The waitlist enum value and notification table are additive, but promotion triggers change registration behaviour, so a code-only rollback without a database restore is not recommended if the migrations have already run.
- Disable the reminder cron first if notification writes are the failing surface.

## Known limitations and deferred work

- **Captain transfer was not implemented.** The current contract keeps the captain in place; a captain cannot remove themselves individually, and removing the whole crew is the existing escape hatch. No registration flow in this scope explicitly requires a handover. Add transfer only if the owner identifies that operational need.
- **In-app notifications only.** No email delivery or notification preferences were added.
- **One-way notifications.** There is no social inbox, direct messages, follows, or likes.
- **Manual waitlist reordering is not supported.** Promotion is FIFO; organizers can promote the next row or remove an entry.
- **Existing registrations without a gamertag are hidden from public rosters** until the player adds one. Organizers see an empty gamertag in the export for those legacy rows.
- **Export includes cancelled rows** with an explicit status so organizers retain an audit view. Contact details are limited to registered and waitlisted participants.
- **Contact details are role-gated, not absent.** The event creator and Staff/Guardian receive verified email and Discord username; Helpers receive roster fields only.
- **Scoring, standings, brackets, rounds, prize claims, Google Sheets, and non-roster exports are out of scope.**
- This worktree also contains unrelated Discord and design-system changes from earlier work. They are not part of this registration report and should be reviewed separately before a combined deployment.

## Explicit statement

At the time of the 2026-11-28 report, no commit had been pushed, no Vercel deployment had been created, and no hosted migration had been applied. On 2026-11-30 the hosted migrations were applied and a production deployment was created; the account-level smoke test in step 6 and the cron/rollback checks remain outstanding.
