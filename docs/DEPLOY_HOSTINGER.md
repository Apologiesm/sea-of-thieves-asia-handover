# Deploying to Hostinger — Business plan / Web Apps

This guide is for the client’s preferred host. It assumes a **Hostinger Website Hosting Business plan or higher** with **Web Apps / Node.js** available.

> **Do not use a VPS for this handover unless the operator is willing to manage the server.** A VPS is a blank Linux machine: Node.js, Nginx, SSL, process supervision, firewall, deployments, backups, and security updates become your responsibility. The managed Web Apps product already runs the Next.js server.

> **Do not use the basic WordPress/PHP-only plan.** Next.js needs a Node.js server. If the plan does not explicitly list Node.js/Web Apps, stop and use Netlify or Render instead.

## 1. Architecture

```text
Hostinger Web App (Next.js Node server)
  │  environment variables, build, cron jobs
  ├─ Supabase (Postgres, Auth, Storage, RLS)
  ├─ Discord OAuth (through Supabase)
  └─ optional Discord bot/webhook
```

The database is not hosted on Hostinger. Keep Supabase as the database/auth/storage provider.

## 2. Before buying or deploying

Confirm in writing with Hostinger support:

1. The plan includes **Web Apps / Node.js**, not only PHP/WordPress.
2. It can run a **Next.js 16 standalone server** from a GitHub repository.
3. The app gets enough memory/CPU for `npm ci` + `npm run build`.
4. Cron jobs are included, or an external scheduler can call HTTPS endpoints.
5. The request timeout is long enough for the official-news sync (up to 60 seconds).
6. A staging app or subdomain is possible; otherwise use a separate Supabase project and test locally before the production cutover.

## 3. Supabase setup

1. Create a Supabase project in **Singapore** (or the region closest to the audience).
2. Save the project reference, project URL, anon key, service-role key, and database password in a password manager.
3. From the project folder:

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push
```

4. Confirm the migration history reaches `0087` and that the storage buckets exist: `avatars`, `gallery`, `covers`, `media`.
5. In Supabase → Authentication → URL Configuration:

```text
Site URL: https://seaofthievesasia.com
Redirect URLs:
  https://seaofthievesasia.com/auth/callback
  https://www.seaofthievesasia.com/auth/callback
  http://localhost:3000/auth/callback
```

6. In Authentication → Providers → Discord: enable it, paste the Discord client id/secret, and add this exact redirect URI in the Discord Developer Portal:

```text
https://<project-ref>.supabase.co/auth/v1/callback
```

7. Do not put the service-role key in any `NEXT_PUBLIC_*` variable or client component.

### Existing database warning

If the Supabase project already has data, take a backup and compare `npx supabase migration list --linked` before pushing. The hosted project was brought to `0087` on 2026-11-30; confirm the target project matches before cutover. Do not skip migrations.

## 4. Hostinger app setup

1. In hPanel, open **Web Apps** (or the Node.js app section) and create a new app.
2. Connect the client-owned GitHub repository and select the production branch.
3. Application type: **Next.js** (Hostinger auto-detects it from `package.json`).
4. Node version: **22**.
5. Build command:

```bash
npm ci && npm run build
```

6. Output directory: `.next`.
7. Hostinger applies `output: "standalone"` automatically. This project exports a config object, which is compatible. Do not change `next.config.ts` to a function config.
8. Add the environment variables from the table below **before** the first build. `NEXT_PUBLIC_*` values are compiled into the browser bundle.
9. Deploy. Watch the build log for missing native dependencies, memory errors, or a missing standalone server.

### Environment variables

| Variable | Required? | Production value |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | Yes | `https://seaofthievesasia.com` |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase anon/public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase service-role key — server secret |
| `CRON_SECRET` | Yes | Long random string; protects cron routes |
| `DISCORD_CLIENT_ID` | Optional (bots) | Discord application client id; the Next.js app does not read it directly |
| `DISCORD_CLIENT_SECRET` | No — set in Supabase | Discord OAuth secret lives in Supabase → Auth → Providers → Discord |
| `DISCORD_EVENTS_SECRET` | Optional | Shared secret for Discord ingestion endpoints |
| `DISCORD_BOT_TOKEN` | Optional | Bot token; the bot application may differ from the OAuth app |
| `DISCORD_GUILD_ID` | Optional | Discord server id |
| `DISCORD_ADMIN_ROLE_ID` / `DISCORD_OWNER_ROLE_ID` | Optional | Discord role ids for sync |
| `DISCORD_COMMAND_SECRET` | Optional | Protects `/webrole` |
| `OWNER_LOGIN_ENABLED` | No | `false` except bootstrap/recovery |
| `OWNER_ACCESS_PASSWORD` | No | Temporary owner entrance secret |
| `OWNER_LOGIN_EMAIL` / `OWNER_LOGIN_PASSWORD` | No | Real owner account credentials for bootstrap only |

Set `OWNER_LOGIN_ENABLED=false` in normal operation. Remove the temporary owner credentials after Discord access works.

Discord OAuth is handled by Supabase. The client id/secret are configured in the Supabase dashboard, not consumed by this Next.js app; only the optional bot/role-sync variables are read by the app or scripts.

## 5. Cron jobs

`vercel.json` cron entries do **not** run on Hostinger. Create two Hostinger cron jobs in hPanel.

| Job | Schedule (UTC) | Endpoint |
|---|---|---|
| Official news/events sync | `0 3 * * *` | `/api/cron/official-news` |
| Event reminders | `0 9 * * *` | `/api/cron/event-reminders` |

Use a command like this, replacing the secret and domain:

```bash
curl -fsS -H "Authorization: Bearer <CRON_SECRET>" \
  https://seaofthievesasia.com/api/cron/official-news \
  >> /home/<hostinger-user>/cron-official-news.log 2>&1
```

```bash
curl -fsS -H "Authorization: Bearer <CRON_SECRET>" \
  https://seaofthievesasia.com/api/cron/event-reminders \
  >> /home/<hostinger-user>/cron-event-reminders.log 2>&1
```

Check the log after the first run. The sync can take up to 60 seconds; if Hostinger times out, call the endpoint from an external scheduler or move the long job to Supabase Edge Functions.

## 6. Domain, SSL, and redirects

1. Point the domain’s DNS at Hostinger using the records hPanel gives you. Keep the domain registered in the client’s name.
2. Enable the free SSL certificate and force HTTPS.
3. Decide whether `www` redirects to the apex or the reverse; keep one canonical origin.
4. Set `NEXT_PUBLIC_SITE_URL` to that canonical origin and redeploy.
5. Update Supabase Auth Site URL and redirect URLs.
6. Confirm the Discord OAuth callback is the Supabase callback, not the Hostinger domain.
7. Check canonical links, `sitemap.xml`, `robots.txt`, and social preview images after the domain switch.

## 7. First Guardian

1. Sign in with Discord once.
2. In Supabase SQL, grant `owner` to that auth user (see `docs/OWNER_SETUP.md`).
3. Open `/admin/control` and verify access.
4. Remove or disable `OWNER_LOGIN_*`; set `OWNER_LOGIN_ENABLED=false`; redeploy.
5. Grant Guardian to a second trusted client owner before removing the bootstrap access.

## 8. Smoke test

From the project folder:

```bash
npm run smoke -- https://seaofthievesasia.com
```

Then manually verify:

- Public pages: `/`, `/events`, `/announcements`, `/gallery`, `/community`, `/about`, `/privacy`, `/terms`, `/security`.
- Discord login round trip and `/notifications`.
- Profile edit and time-zone change.
- Event registration, waitlist, crew creation, withdrawal.
- Gallery link submission and Staff approval; approval notification.
- Admin gallery review, role management, audit log.
- Organizer `.xlsx` and CSV export; Contact details only for creator/Staff.
- Both cron endpoints return 200.
- `/api/health` returns `{"status":"ok"}`.
- Mobile layout and first-load speed after idle.

Detailed checklist: `docs/GO_LIVE_CHECKLIST.md`.

## 9. Backups and monitoring

- Enable Supabase backups and confirm the retention window for the plan.
- Take a manual database backup before migrations and before DNS cutover.
- Storage objects are not in a database dump; back up private gallery objects separately if they matter.
- Add external uptime monitoring for `/api/health` and both public pages.
- Add Sentry or equivalent for application exceptions. Hostinger runtime logs alone are not error tracking.
- Monitor cron logs and `sync_state` timestamps.
- Keep the previous Hostinger deployment available for rollback.

## 10. Rollback

- **App:** redeploy the previous successful build in Hostinger’s deployment history.
- **Database:** restore a Supabase backup. Migrations are forward-only; there are no down migrations.
- **Domain:** if DNS has not propagated far, switch the DNS record back to the previous host. Keep the old host active until the new one passes.

## 11. Hostinger caveats

- **On-demand process:** after idle traffic, the Node process may stop. The next request cold-starts it. Test the first-load time.
- **No per-PR previews:** use a separate staging app or a staging subdomain.
- **No Vercel cron:** configure Hostinger cron jobs.
- **Request timeout:** verify it supports the 60-second sync.
- **Build memory:** if `npm run build` runs out of memory, use a larger plan or Netlify/Render; do not “fix” it by disabling tests.
- **No built-in error tracking:** add external monitoring.

## 12. If Hostinger does not work

Use **Netlify** as the managed fallback. It supports Next.js App Router, server rendering, image CDN, previews, and rollbacks through its Next.js adapter. Connect the same repository, set the same environment variables, and test the same checklist.

If the client insists on a VPS, treat it as a separate infrastructure project with a monthly maintenance agreement. Do not hand a non-technical client an unmanaged server.

## 13. Reference links

- [Hostinger Next.js documentation](https://docs.hostinger.com/node.js/overview-1/next)
- [Hostinger Node.js overview](https://docs.hostinger.com/node.js/overview)
- [Hostinger cron jobs](https://docs.hostinger.com/websites/cron-jobs)
- [Hostinger deployments](https://docs.hostinger.com/node.js/deployments)
- [Hostinger environment variables](https://docs.hostinger.com/node.js/environment-variables)