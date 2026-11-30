# Developer handover — technical orientation

This is the short technical guide for the next developer. The full reference is `README.md`; this document tells you where to start and what to be careful about.

Production status (2026-11-30): hosted Supabase is at migration `0087`, Vercel production is live at `https://sea-of-thieves-asia.vercel.app`, and `/api/health` plus the public routes returned `200`. Hosted OAuth, member upload, and cron execution still need account-level testing.

## 1. What the application is

A server-rendered community platform for Sea of Thieves Asia: public event/news/gallery pages, Discord-authenticated member area, event registration and crews, gallery moderation, notifications, reports, and a Staff/Guardian admin area.

## 2. Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16.4 App Router, React 19.3, TypeScript 6 |
| Styling | Tailwind CSS 4.3, project CSS in `src/app/globals.css` and `src/app/paper.css` |
| Database/auth/storage | Supabase Postgres, Auth, Storage, RLS, RPCs |
| Validation | Zod 4 |
| Markdown | `react-markdown` + `remark-gfm`, raw HTML disabled |
| Discord | OAuth through Supabase; optional `discord.js` bots and webhooks |
| Tests | Node test runner (`tests/`) and pgTAP (`supabase/tests/`) |
| CI | GitHub Actions: local Supabase, pgTAP, Node tests, lint, typecheck, build; no automatic deploy |
| Current hosting | Vercel production at `https://sea-of-thieves-asia.vercel.app`; Hostinger is being evaluated |

## 3. Architecture in one diagram

```text
Browser
  │  HTTPS, Supabase session cookies
  ▼
Next.js server (Server Components + Route Handlers + proxy.ts)
  │  requireUser / requireModerator / requireAdmin / requireOwner
  │  Zod validation, CSRF origin guard, rate limits
  ▼
Supabase
  ├─ Postgres tables + RLS policies + SECURITY DEFINER RPCs
  ├─ Auth (Discord OAuth)
  └─ Storage buckets: avatars, gallery, covers, media
```

Security is layered: UI hiding is not the boundary. The server checks the session and role, and Postgres RLS is the final backstop. The service-role key is server-only.

## 4. Repository map

| Path | Purpose |
|---|---|
| `src/app/(public)/` | Public pages: home, events, announcements, gallery, about, policies |
| `src/app/admin/` | Staff/Guardian pages: events, gallery, users, reports, settings, control |
| `src/app/api/` | Route handlers for auth, events, registration, crews, gallery, notifications, admin, cron |
| `src/components/` | UI grouped by feature (event, gallery, admin, content, layout, official, profile) |
| `src/lib/m8/auth.ts` | Auth/role guards and audit helper |
| `src/lib/supabase/` | Browser, SSR/cookie, and service-role clients |
| `src/lib/gallery/` | Link parsing, provider allowlist, embed URLs |
| `src/lib/community/` | Roster queries, XLSX/CSV export |
| `src/lib/site/` | Settings, layout, feature flags, cached public config |
| `src/proxy.ts` | Session refresh and cross-origin mutation guard |
| `supabase/migrations/` | Schema, RLS, triggers, RPCs, buckets |
| `supabase/tests/` | pgTAP policy and invariant tests |
| `tests/` | Node unit tests |
| `docs/` | Deployment, security, QA, Discord, owner setup |

## 5. Request lifecycle

1. `src/proxy.ts` refreshes the Supabase session cookie for protected routes and rejects cross-origin mutations.
2. A Server Component or route handler creates the cookie-aware Supabase client.
3. `requireUser()` returns `null` early when there is no auth cookie; protected routes redirect or return 401/403.
4. Role checks use the database (`user_roles`), not a client-supplied role.
5. Queries run under RLS with the user’s session. Server-only operations use the service-role client after a role check.
6. Public settings/layout are cached with `unstable_cache` for 60 seconds and invalidated by admin writes; direct database edits can take up to 60 seconds to appear.

## 6. Roles and permissions

Internal role keys differ from display labels:

| Display | Internal |
|---|---|
| Pirate | `member` |
| Partner | `moderator` |
| Staff | `admin` |
| Guardian | `owner` |

Role changes go through `admin_set_role`; the last Guardian cannot be demoted. Server helpers re-check the role on every protected request, so a stale UI cannot retain access.

## 7. Database and RLS

Key tables: `profiles`, `profile_private`, `events`, `event_registrations`, `event_crews`, `event_crew_members`, `event_helpers`, `notifications`, `gallery_items`, `announcements`, `reports`, `audit_log`, `discord_memberships`, `user_roles`, `site_settings`, `site_settings_public`, `site_layout_config`.

Rules:

- Add a new numbered migration; never edit an applied migration.
- Add pgTAP coverage for new RLS policies, triggers, and RPCs.
- Keep private fields out of public RPCs and exports.
- The service-role key bypasses RLS; never import it into a Client Component.
- The `gallery` bucket is private; approved files use signed URLs.
- `audit_log` is append-only and must not be deleted casually.

## 8. Tests and checks

```bash
npm test                 # Node unit tests
npm run supabase:test    # pgTAP; requires local Supabase
npm run typecheck
npm run lint
npm run build
npm run smoke -- https://your-domain.example   # after deploy
```

The CI workflow starts a local Supabase stack, resets it, runs pgTAP, then Node tests, lint, typecheck, and build. It does not deploy. Do not move database tests to the hosted project.

## 9. Common maintenance tasks

| Task | Where |
|---|---|
| Change public copy/social links | `src/lib/content/site-config.ts` |
| Change homepage composition | `src/components/home/home-page.tsx` |
| Add/change API | `src/app/api/**/route.ts` + README §13 |
| Add a table/column/policy | New `supabase/migrations/NNNN_*.sql` + pgTAP test |
| Change role rules | `admin_set_role` migration, `src/lib/m8/auth.ts`, admin UI |
| Change gallery providers | `src/lib/gallery/` + tests |
| Change cron | `vercel.json` on Vercel; host cron panel elsewhere; route in `src/app/api/cron/` |
| Change deployment | `.github/workflows/ci.yml`, hosting docs |

## 10. Deployment gotchas

- `vercel.json` cron entries are Vercel-only. On Hostinger/Netlify, configure equivalent scheduled jobs.
- `.github/workflows/ci.yml` runs checks only and has no hosting credentials. Deploy separately after the migration gate.
- `NEXT_PUBLIC_*` variables are baked at build time; changing one requires a rebuild/redeploy.
- The official-news sync can take up to 60 seconds. Check the host’s request timeout.
- Hostinger Node apps may sleep after idle traffic; the first request can be slow.
- There are no per-PR previews on a basic Hostinger app. Use a separate staging app or Netlify previews.
- Do not deploy current code against a database below migration `0087`.
- Keep `OWNER_LOGIN_ENABLED=false` except during bootstrap/recovery.

## 11. Known gaps

Read README §21 before changing anything. The highest-impact items are:

- Hosted migrations are behind the repository.
- No staging database.
- In-memory rate limits, not shared across instances.
- No app-level MFA.
- Some less-used forms still use raw `fetch`.
- External cover media is hotlinked.
- No per-account storage quota or automated image moderation.
- Unused `three`/`gsap`/React Three Fiber dependencies.

## 12. Ten-minute walkthrough

1. `README.md` §4–6.
2. Public pages and signed-in member flow.
3. Event registration/crews and organizer export.
4. Gallery moderation and notifications.
5. Admin roles and audit log.
6. Supabase table/RLS view.
7. Tests and deployment docs.

## 13. Where to go next

- Full guide: `README.md`
- Hosting: `docs/DEPLOY_HOSTINGER.md`
- Launch checklist: `docs/GO_LIVE_CHECKLIST.md`
- Client ownership: `docs/CLIENT_HANDOVER.md`
- Security: `docs/security-audit.md` and README §19
- Known gaps: README §21