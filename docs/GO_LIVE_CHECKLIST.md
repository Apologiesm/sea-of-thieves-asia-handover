# Go-live and handover checklist

Use this for a new production launch or a hosting/domain migration. Do not mark a section complete because it looks right; record the evidence.

## 1. Ownership and accounts

- [ ] Domain is registered in the client’s name, with client-controlled recovery email.
- [ ] Client owns the Hostinger/Netlify account and billing.
- [ ] Client owns the Supabase organization/project and billing.
- [ ] Client owns the GitHub organization/repository (developer is an admin, not the sole owner).
- [ ] Client owns the Discord server and developer application.
- [ ] Client owns the business email and monitoring account.
- [ ] At least two client owners can recover each account.
- [ ] Developer access is personal, not a shared client password.
- [ ] Written IP/licence, support, data, and handover terms are signed.

## 2. Source and secrets

- [ ] Repository is clean and the handover commit is pushed to a branch/repo the client controls.
- [ ] `node_modules`, `.next`, `.env.local`, `.vercel`, and `supabase/.temp` are not in the handover archive.
- [ ] `.env.example` lists every variable, with no real secrets.
- [ ] No service-role key, bot token, database password, or owner password appears in the repo, docs, screenshots, or chat.
- [ ] `OWNER_LOGIN_ENABLED=false` in production after bootstrap.
- [ ] Temporary owner credentials are removed/rotated.
- [ ] GitHub Actions secrets are recreated under the client repository; old personal tokens are revoked.

## 3. Database

- [ ] Production Supabase project is in the intended region (Singapore unless tested otherwise).
- [ ] A backup exists before any migration.
- [ ] `npx supabase migration list --linked` shows every migration through `0087` applied.
- [ ] Storage buckets exist: `avatars`, `gallery`, `covers`, `media`.
- [ ] RLS is enabled on all application tables; pgTAP database tests pass on a fresh local reset.
- [ ] Auth Site URL and redirect URLs use the final HTTPS domain.
- [ ] Discord provider is configured; the Discord Developer Portal callback is the Supabase callback.
- [ ] First Guardian exists; a second Guardian exists before removing bootstrap access.
- [ ] `audit_log` records role changes and exports.

## 4. Hosting

- [ ] Hosting is a Node.js/Web Apps plan (Hostinger Business+ or Netlify), not PHP/WordPress/VPS unless managed.
- [ ] Node 22 is selected.
- [ ] Build command is `npm ci && npm run build`; output is `.next`.
- [ ] Production build succeeds on the host, not just locally.
- [ ] All environment variables are set for the production environment.
- [ ] `NEXT_PUBLIC_SITE_URL` is the final HTTPS origin and a redeploy followed the change.
- [ ] Custom domain resolves; SSL is valid; HTTP redirects to HTTPS.
- [ ] One canonical host (`www` vs apex) is enforced.
- [ ] `/api/health` returns 200 and `{"status":"ok"}`.
- [ ] Rollback build/deployment is available.

## 5. Scheduled jobs

- [ ] `0 3 * * *` UTC calls `/api/cron/official-news` with `Authorization: Bearer <CRON_SECRET>`.
- [ ] `0 9 * * *` UTC calls `/api/cron/event-reminders` with the same header.
- [ ] Both jobs return 200 and log output is retained.
- [ ] `sync_state` timestamps advance after the first run.
- [ ] Hostinger request timeout supports the official-news sync (up to 60 seconds).
- [ ] If the app sleeps on idle, the first request after idle is tested.

## 6. Authentication and permissions

- [ ] Discord login completes a real round trip.
- [ ] Logout clears the session.
- [ ] Anonymous users are redirected from protected pages.
- [ ] A normal Pirate cannot open Staff/Guardian pages or APIs.
- [ ] Staff can review events/gallery and manage permitted roles.
- [ ] Guardian can open `/admin/control` and manage site settings.
- [ ] Last-Guardian protection works.
- [ ] A stale browser tab cannot retain access after a role is removed.

## 7. Product smoke test

- [ ] Public pages: `/`, `/events`, `/announcements`, `/gallery`, `/community`, `/about`, `/privacy`, `/terms`, `/security`.
- [ ] Event create → Staff review → approve → public visibility.
- [ ] Event registration, waitlist, crew creation, withdrawal, promotion.
- [ ] Organizer `.xlsx` and CSV export; Contact details only for creator/Staff; no Discord IDs, phone, address, or payment data.
- [ ] Gallery link submission → Staff inline video review → approve; uploader notification.
- [ ] Report submission and moderation queue.
- [ ] Notifications inbox and unread avatar dot.
- [ ] Profile edit and time-zone change.
- [ ] Mobile navigation, account menu, and forms.
- [ ] 404 and error pages behave correctly.
- [ ] No placeholder contact/social links are visible.

## 8. Performance and reliability

- [ ] First-load performance tested from Asia, not just the developer’s machine.
- [ ] The app is not deployed to US East while Supabase is in Singapore.
- [ ] Uptime monitor checks `/api/health` and the homepage.
- [ ] Error tracking captures a test exception and sends an alert.
- [ ] Daily database backup and retention are confirmed.
- [ ] Storage backup/retention is confirmed for private gallery files.
- [ ] Cron failures alert someone.
- [ ] A rollback was rehearsed or documented.

## 9. Content and legal

- [ ] Real contact email and social links are set in `src/lib/content/site-config.ts`.
- [ ] Privacy, terms, conduct, security, and data-request pages reflect the client’s actual process.
- [ ] Unofficial fan disclaimer is visible.
- [ ] Sea of Thieves/Rare/Microsoft trademark and asset usage is reviewed.
- [ ] IP/licence and account ownership are in writing.
- [ ] Moderation owner and escalation process are agreed.
- [ ] No fake events, members, statistics, or links are seeded.

## 10. Handover

- [ ] Client receives the final source archive and repository access.
- [ ] Client receives a list of accounts, project IDs, domains, and env variable names (not secret values in chat).
- [ ] Secrets are transferred through a password manager and rotated.
- [ ] Developer access is removed or reduced after the transition period.
- [ ] A named support contact and response expectations are agreed.
- [ ] The next developer can run the app from a fresh checkout using `HANDOVER.md`.
- [ ] A post-launch review is scheduled for 48 hours and 7 days.

---

**Launch rule:** if the hosted database is behind, login is unverified, or the cron jobs have not run successfully, do not call the site “live.” Keep the old host/domain available until the new one passes.
