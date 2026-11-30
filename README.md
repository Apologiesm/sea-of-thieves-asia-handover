# Sea of Thieves Asia — Community Platform

**An unofficial, community-run website for Sea of Thieves players across Asia.**

> Sea of Thieves Asia is a fan project. It is not affiliated with, endorsed by, or connected to Rare, Xbox, Microsoft, or Sea of Thieves. Sea of Thieves and related marks belong to their respective owners.
>
> **Receiving this project?** Start with [`HANDOVER.md`](HANDOVER.md), then read the deployment and handover documents it links. The source is ready to hand over and the production deployment is live; the hosted account-level smoke test, client content, and ownership paperwork remain separate.

This README is the complete orientation guide to the repository. It explains what the site does, how it is put together, every service it talks to, how to run it locally, how the database and permissions work, how each feature behaves, how to deploy it, and what is intentionally unfinished.

If you only read one section, read [Local development from zero](#7-local-development-from-zero) and [Environment variables](#8-environment-variables). If you are changing behaviour, also read [Database, RLS, and storage](#9-database-rls-and-storage) and [Authentication and roles](#10-authentication-and-roles).

---

## Table of contents

1. [What this project is](#1-what-this-project-is)
2. [Current status and deployment](#2-current-status-and-deployment)
3. [Feature tour](#3-feature-tour)
4. [Technology stack](#4-technology-stack)
5. [Architecture at a glance](#5-architecture-at-a-glance)
6. [Repository map](#6-repository-map)
7. [Local development from zero](#7-local-development-from-zero)
8. [Environment variables](#8-environment-variables)
9. [Database, RLS, and storage](#9-database-rls-and-storage)
10. [Authentication and roles](#10-authentication-and-roles)
11. [How each feature works](#11-how-each-feature-works)
12. [Pages and routes](#12-pages-and-routes)
13. [API reference](#13-api-reference)
14. [Scripts and commands](#14-scripts-and-commands)
15. [Design system, content, and assets](#15-design-system-content-and-assets)
16. [Testing and quality checks](#16-testing-and-quality-checks)
17. [Deployment](#17-deployment)
18. [Operations runbook](#18-operations-runbook)
19. [Security and privacy model](#19-security-and-privacy-model)
20. [Troubleshooting](#20-troubleshooting)
21. [Known gaps and dormant code](#21-known-gaps-and-dormant-code)
22. [Credits, trademarks, and licence](#22-credits-trademarks-and-licence)

---

## 1. What this project is

Sea of Thieves Asia (SOTA) is a full-stack community platform with four jobs:

1. **Show what is happening.** A visitor can see live and upcoming community events, the official Sea of Thieves event schedule, official news, and Discord announcements without signing in.
2. **Let pirates participate.** A signed-in Pirate can RSVP, comment, submit a community event for review, share a gallery link, report content, choose a display time zone, and manage their profile.
3. **Let the community team run it.** Partners moderate reports and can publish announcements. Staff review events and gallery links, manage users and content, and read the audit log. Guardians own the site-wide controls, including Discord settings and destructive operations.
4. **Stay honest when there is no content.** The database starts empty. Empty lists render real empty states; the site does not seed fake events, fake members, fake statistics, or fake links. Placeholder external links render as "Coming soon" instead of pretending to work.

The UI is built around an editorial, nautical look: deep-sea gradients, paper panels, serif display type, hand-drawn SVG ornaments, and photography from the community. The current homepage is a deliberately composed landing page rather than a generic CMS page.

### What it is not

- It is not an official Rare or Microsoft product.
- It is not a general-purpose social network. There are no direct messages, follows, likes, or algorithmic feeds.
- It is not a real-time game integration. Discord and the official website are polled/synced; the in-game client is not connected.
- It is not a store, payment system, or advertising platform. There is no checkout, ad script, or analytics tracker.

---

## 2. Current status and deployment

| Item | Value |
|---|---|
| Nature of project | Unofficial fan community platform |
| Application | Next.js App Router, server-rendered; production deployment on Vercel |
| Production URL referenced by this repo | `https://sea-of-thieves-asia.vercel.app` |
| Deployment trigger | Push or pull request runs `.github/workflows/ci.yml` (checks only). Production deploys are manual |
| Database | Hosted Supabase Postgres with Row Level Security (RLS) |
| Local database | Supabase CLI + Docker |
| Seed data | None. `supabase/seed.sql` is intentionally empty |
| Default display time zone | UTC; each visitor may choose another supported zone |
| Scheduled jobs | Two daily jobs: official sync at 03:00 UTC and event reminders at 09:00 UTC. Vercel uses `vercel.json`; other hosts need equivalent cron jobs |
| Schema head | 85 SQL migrations numbered `0001` through `0087`; numbers `0017` and `0021` do not exist |
| Application surface | 38 `page.tsx` routes and 53 `api/**/route.ts` handlers |
| Local verification snapshot | 2026-11-30: `npm test` 110/110, `npx supabase db test` 340/340, typecheck, lint (0 errors, 3 existing warnings), production build, and local smoke 14/14 passed. This is local verification, not a hosted smoke test |
| Hosted verification | 2026-11-30: the hosted project was brought to migration `0087`, and production was deployed to `https://sea-of-thieves-asia.vercel.app`. `/api/health` returned `200` with RLS enforced; home, events, gallery, login, assets, sitemap, and robots returned `200`. Hosted OAuth round-trip, member upload, cron, and destructive admin flows were not tested |
| Handover package | `HANDOVER.md`, `docs/DEVELOPER_HANDOVER.md`, `docs/DEPLOY_HOSTINGER.md`, `docs/GO_LIVE_CHECKLIST.md`, and `docs/CLIENT_HANDOVER.md` |

### Release model

The repository uses a review flow: work on a branch, open a pull request, and merge only after CI passes. GitHub Actions runs the database, unit, lint, typecheck, and build checks; it does not deploy. There is no staging environment configured in the repository.

Hostinger deployment is documented separately in [`docs/DEPLOY_HOSTINGER.md`](docs/DEPLOY_HOSTINGER.md). The hosted database is at `0087`, and the production site is live on Vercel. A Hostinger cutover still requires the target environment variables, both cron jobs, and the full smoke test.

`.github/workflows/ci.yml` contains no hosting credentials. Configure deployment for the chosen host separately and keep it behind a manual approval.

### Content state

The code and schema are complete enough to run a real community, but a fresh database has no users or content. The first Guardian must be created deliberately: sign in once with Discord, then grant the `owner` role in Supabase SQL (or through an existing Staff/Guardian using the role manager). Do not rely on a seeded administrator; there is no default password and no default account.

---

## 3. Feature tour

### Public, no account required

- **Home page** (`/`) — hero, community event carousel, live-event card, official in-game update card, regional clock, community news card, and gallery strip.
- **Events** (`/events`) — list and calendar views, filters, countdowns, community events, official event occurrences, and Discord-sourced partner events.
- **Announcements** (`/announcements`) — community-written news in Markdown, plus official news headlines and a native Discord announcement feed.
- **Gallery** (`/gallery`) — approved community screenshots, clips, and media links, with detail pages.
- **About** (`/about`) — what the community is and how to join.
- **Voyage tools** (`/tools`) — a browser-local pre-sail checklist and links to useful pages.
- **Policies** — privacy, terms, code of conduct, security reporting, and data deletion instructions.
- **Official event countdown** — driven by the official Sea of Thieves Event Hub, independent of whether any community member has posted anything.

### Signed-in Pirate

- Discord sign-in through Supabase Auth.
- Add a required Sea of Thieves gamertag, and edit display name, avatar roster visibility, country/region, preferred language, platform, Twitch URL, and YouTube URL.
- Read in-app registration, waitlist, promotion, event review decision, gallery approval, and event reminder notifications at `/notifications`. The profile avatar shows a small dot when anything is unread, and the account menu links to the inbox. Email and Discord identity are never included.
- Choose one of 15 supported display time zones. The setting follows the account across devices.
- RSVP to events as going, maybe, or cannot go.
- Comment on events.
- Submit a community event for Staff review; edit or delete your own submission.
- Open `/community` to manage events you created or help with, including the roster, waitlist, check-in, organizer `.xlsx` workbook, secondary roster CSV, and helper invitations when you hold the matching event permission.
- Submit a gallery link (YouTube, Vimeo, Streamable, or a direct image/video URL). Normal member links enter the moderation queue.
- Report a profile, event, comment, gallery item, or announcement privately.
- Delete the account and its app data from Settings.

### Partner (internal role: `moderator`)

- Everything a Pirate can do.
- Upload gallery files directly; Partner-and-above uploads are approved immediately.
- Approve or reject gallery submissions.
- Review and action private reports.
- Write, publish, edit, pin, archive, and delete their own announcements. Deletion is author-only at every level: nobody can delete another author's post, even through master controls. Partners gained the right to delete their own in migration 0043; before that only Staff+ authors could.
- Access `/announcements/new`, `/admin/announcements`, `/admin/gallery`, and `/admin/reports` directly.

### Staff (internal role: `admin`)

- Everything a Partner can do.
- Open the Staff dashboard at `/admin`.
- Review event submissions: approve (publishes the event and optionally posts it to Discord) or reject.
- Change event status and delete any event.
- Manage users and roles, except granting Guardian.
- Read the sensitive-action audit log.
- Access `/admin/events`, `/admin/users`, and `/admin/settings`.

### Guardian (internal role: `owner`)

- Everything a Staff member can do, because the database treats owners as admins and moderators for access checks.
- Access `/admin/master` and `/admin/control`.
- Edit any supported content through the master content API.
- Approve or reject pin requests for community events. Only one event can be featured at a time.
- Grant the Guardian role to another user.
- Change site layout/navigation order, feature flags, kill switches, Discord feed channels, and the outgoing Discord webhook.
- Use Guardian-only destructive controls.

### Discord and automation

- Ingest Discord events and announcements through protected HTTP endpoints.
- Post new published announcements and approved events to a Discord webhook (optional).
- Run two optional `discord.js` bots: a slash-command role bot and a channel-to-website announcement bot.
- Sync Discord server roles to website roles on demand (owner/admin/member mapping).
- Refresh official Sea of Thieves news and the official event schedule once a day.

---

## 4. Technology stack

These are the actual versions declared in `package.json` and the lockfile at the time of writing.

| Layer | Technology | Version | Notes |
|---|---|---|---|
| Framework | Next.js | `16.4.6` | App Router, React Server Components, Route Handlers, Proxy |
| UI runtime | React / React DOM | `19.3.1` | Server and client components |
| Language | TypeScript | `6.0.3` | `strict: true`; path alias `@/*` maps to `src/*` |
| Styling | Tailwind CSS | `4.3.5` | Via `@tailwindcss/postcss`; theme tokens in `src/app/globals.css` |
| Custom styling | `paper.css` + global CSS | — | Paper textures, nautical ornaments, layout-specific rules |
| Database | Supabase Postgres | Hosted or local CLI | SQL migrations, RLS, triggers, RPC functions |
| Auth | Supabase Auth | `@supabase/supabase-js` `2.119.2`, `@supabase/ssr` `0.12.7` | Discord OAuth; cookie-based SSR sessions |
| Storage | Supabase Storage | — | `avatars`, `gallery`, `covers`, `media` buckets |
| Validation | Zod | `^4.6.7` | Request/form schemas and sanitisation |
| Markdown | `react-markdown` + `remark-gfm` | `^10.1.0` / `^4.0.1` | Announcement bodies; no raw HTML injection |
| Motion | GSAP | `3.15.1` | Still in `package.json` but unused. The scroll components that imported it were removed. |
| 3D | Three.js + React Three Fiber | `0.187.0` / `9.8.2` | Still in `package.json` but unused. The ocean scene that imported it was removed. |
| Discord bots | `discord.js` | `^14.22.0` | Dev dependency, used by `scripts/*.mjs` |
| Unit tests | Node.js test runner | Built in | `node --test tests/` |
| Lint | ESLint + `eslint-config-next` | `9.39.5` / `16.4.6` | Core Web Vitals + TypeScript rules |
| Database tests | Supabase CLI / pgTAP | `3.2.0` | `supabase/tests/*.sql` |
| Hosting | Vercel | — | Production deployment and daily cron |
| CI | GitHub Actions | — | Database/unit tests, lint, typecheck, and build; no automatic deploy |
| Fonts | `next/font/google` | — | Cinzel and Alegreya, self-hosted at build time |

### Deliberately absent

- No UI component library (no shadcn, MUI, Chakra, Bootstrap). Components are hand-written.
- No analytics, advertising, session-replay, or tracking scripts.
- No external font request at runtime. Fonts are downloaded and self-hosted by `next/font` at build time.
- No ORM. Queries use the Supabase JavaScript client and SQL migrations.
- No Redis, queue, or background worker service. The only scheduled work is the two Vercel cron routes (official sync and event reminders).

---

## 5. Architecture at a glance

```text
Browser
  │  HTML, RSC payloads, fetch() to same-origin route handlers
  ▼
Next.js 16 on Vercel
  ├─ Server Components ........ read data through Supabase SSR client
  ├─ Client Components ........ forms, menus, sliders, clocks, uploaders
  ├─ Route Handlers ........... JSON APIs under /api/*
  ├─ Proxy (src/proxy.ts) ..... session refresh + origin guard
  └─ Service-role client ...... server-only privileged writes
        │
        ├─ Supabase Auth (Discord OAuth, cookies)
        ├─ Supabase Postgres (RLS, triggers, RPC functions)
        ├─ Supabase Storage (private gallery/avatars, public covers/media)
        ├─ Official Sea of Thieves news + Event Hub (through fetch/proxy)
        └─ Discord API / webhooks

Discord bots ──HTTP POST──▶ /api/discord/events
                         ──▶ /api/discord/announcements
                         ──▶ /api/discord/role-command
                         ──▶ /api/webhooks/discord (combined ingress)
```

### Request lifecycle

1. `src/proxy.ts` runs for every non-static request. For `POST`, `PATCH`, `PUT`, and `DELETE` it rejects a foreign `Origin` header. It then refreshes the Supabase session cookie so Server Components see the current user.
2. Server Components call helpers such as `requireUser()`, `requireModerator()`, `requireAdmin()`, or `requireOwner()`, or they use the anonymous Supabase client for public reads. RLS still applies.
3. Client Components call same-origin `/api/*` route handlers. The handlers validate JSON with Zod, authenticate using the cookie client, and only then write.
4. Privileged tasks that must bypass RLS (account deletion, gallery storage cleanup, official sync, Discord ingestion, role sync) use the service-role client in `src/lib/supabase/admin.ts`. That module is `server-only`.
5. Sensitive actions call the `log_admin_action` RPC or `logAudit()` where the acting role is allowed to write the audit log.

### Rendering and freshness

- Public pages are server-rendered and generally dynamic where they read live database state.
- API routes that depend on session or writes set `export const dynamic = "force-dynamic"`.
- The official-content cron sets `maxDuration = 60` because it performs two sequential external syncs.
- A small client component, `EventBoundaryRefresh`, schedules a refresh at the next event start/end boundary so live badges do not stay stale until a manual reload.
- `LiveRefresh` periodically refreshes relevant server data without a full-page reload.

### Why both SSR and route handlers exist

Server Components are used for first render and SEO: events, announcements, gallery items, profiles, and official content are readable without client JavaScript. Route handlers are used for mutations, external ingestion, and cases where a client form needs a JSON response. Authorisation is always re-checked on the server; hiding a button is never treated as security.

---

## 6. Repository map

```text
.
├─ src/
│  ├─ app/
│  │  ├─ (public)/                 Public route group: about, events, announcements, gallery, report
│  │  ├─ admin/                    Staff and Guardian pages
│  │  ├─ api/                      Route handlers (see API reference)
│  │  ├─ auth/                     OAuth callback and logout
│  │  ├─ login/                    Sign-in page and Guardian fallback action
│  │  ├─ profile/                  Private profile page
│  │  ├─ settings/                 Account and privacy settings
│  │  ├─ tools/                    Browser-local voyage checklist
│  │  ├─ privacy/, terms/, conduct/, security/, data-request/
│  │  ├─ layout.tsx                Root metadata, fonts, header/footer, providers
│  │  ├─ page.tsx                  Home page entry
│  │  ├─ globals.css               Tailwind import + design tokens + base styles
│  │  ├─ paper.css                 Paper-panel and nautical decorative styles
│  │  └─ icon.svg                  Original compass-star favicon
│  ├─ components/
│  │  ├─ admin/                    Staff/Guardian controls and review queues
│  │  ├─ content/                  Forms, cards, markdown, uploader, report, role manager
│  │  ├─ discord/                  Discord announcement/event feeds
│  │  ├─ event/                    Event forms, calendar, countdown, RSVP, comments
│  │  ├─ gallery/                  Gallery media renderer
│  │  ├─ home/                     The composed homepage and carousel
│  │  ├─ layout/                   Header, footer, page header, brand lockup
│  │  ├─ official/                 Official news and event components
│  │  ├─ paper/                    SVG paper definitions and ornaments
│  │  ├─ profile/                  Profile/settings forms
│  │  ├─ system/                   Time-zone provider and live refresh
│  │  └─ ui/                       Small primitives: Card, Container, Badge, buttons
│  ├─ lib/
│  │  ├─ admin/                    Master-content column allowlists
│  │  ├─ content/                  Site config, navigation, copy, placeholder contract
│  │  ├─ crew/                     Only validation.ts survives: sanitisers used by the event and announcement forms
│  │  ├─ discord/                  Outbound webhook embeds
│  │  ├─ env.ts                    Site-URL resolution
│  │  ├─ event/                    Event types, validation, queries, time formatting
│  │  ├─ gallery/                  Link parsing, provider allowlist, embed URLs
│  │  ├─ live/                     Live/next/pinned event queries
│  │  ├─ m8/                       Shared auth guards, validation, content queries
│  │  ├─ official/                 News sync, Event Hub parsing, schedule expansion
│  │  ├─ profile.ts                Editable profile schema and normalisation
│  │  ├─ rate-limit.ts             In-memory per-process limiter
│  │  ├─ site/                     Feature flags, Discord settings, layout/kill switches
│  │  ├─ supabase/                 Browser, SSR, and service-role clients
│  │  └─ time/                     UTC/IANA time-zone system and formatting
│  └─ proxy.ts                     Next 16 proxy: protected-page session refresh + CSRF origin guard
├─ supabase/
│  ├─ migrations/                  85 SQL migrations (numbered through 0087; gaps at 0017 and 0021)
│  ├─ tests/                       pgTAP RLS/security tests
│  ├─ seed.sql                     Intentionally empty
│  └─ config.toml                  Local ports, auth, storage, Discord provider
├─ scripts/                        Discord role bot and announcement bot
├─ tests/                          Node test-runner unit tests
├─ public/                         Brand, media, backgrounds, news fallback imagery
├─ docs/                           Supplementary setup, content, asset, and audit notes
├─ .github/workflows/ci.yml         CI tests/lint/typecheck/build; no deploy
├─ next.config.ts                  Image allowlist + CSP/security headers
├─ vercel.json                     Framework + daily cron
└─ package.json                    Scripts and dependency versions
```

### The most important files

| File | Why it matters |
|---|---|
| `src/lib/content/site-config.ts` | Public copy, social links, event format labels, footer columns, placeholder contract |
| `src/lib/m8/auth.ts` | `requireUser`, `requireModerator`, `requireAdmin`, `requireOwner`, audit helper |
| `src/lib/supabase/server.ts` | Cookie-aware Supabase client used by Server Components and APIs |
| `src/lib/supabase/admin.ts` | Service-role client; never import from client code |
| `src/proxy.ts` | Session refresh and cross-origin mutation guard |
| `next.config.ts` | CSP, HSTS, image remote patterns, security headers |
| `supabase/migrations/` | The real database contract; RLS, triggers, RPCs, buckets |
| `src/lib/site/layout.ts` | Kill switches, nav order, layout defaults |
| `src/lib/site/settings.ts` | Feature flags and Discord channel/webhook settings |
| `src/lib/official/schedule.ts` | Pure official-event recurrence and live/next logic |
| `src/lib/event/validation.ts` | Community event input rules |

---

## 7. Local development from zero

### Prerequisites

| Tool | Requirement | Why |
|---|---|---|
| Node.js | 20.9+; **22 LTS recommended** | Next.js 16 and the CI workflow use Node 22 |
| npm | 10+ | Uses `package-lock.json`; `npm ci` is reproducible |
| Git | Any current version | Clone and version control |
| Docker | Docker Desktop, or Docker Engine + Compose | `supabase start` runs the local stack in containers |
| Supabase CLI | Installed by `npm ci` as a dev dependency | No global install needed |
| Discord application | Optional | Only for real sign-in, bot role sync, or Discord feed testing |
| Vercel account | Optional | Only for deployment |

> Windows note: the project has been developed from Windows with the repository inside WSL. Any platform works, but keep the repository on a case-sensitive Linux filesystem when using WSL; running `npm` against `/mnt/c` is slower and can produce file-watching issues.

### 7.1 Clone and install

```bash
git clone <repository-url> sea-of-thieves-asia
cd sea-of-thieves-asia
npm ci
```

Use `npm install` only when intentionally updating dependencies. `npm ci` respects the lockfile and is what CI uses.

### 7.2 Start the local Supabase stack

```bash
npx supabase start
npx supabase status
```

The first start downloads images and can take several minutes. Default local endpoints:

| Service | URL |
|---|---|
| API / Auth / Storage gateway | `http://127.0.0.1:54321` |
| Postgres | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |
| Studio | `http://127.0.0.1:54323` |
| Inbucket (local email) | `http://127.0.0.1:54324` |

`npx supabase status` prints the local anon key and service-role key. Use those values in `.env.local`. The local service-role key is safe only because it is local; never commit any key.

### 7.3 Create `.env.local`

```bash
cp .env.example .env.local
```

Fill at minimum:

```dotenv
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<local anon key from supabase status>
SUPABASE_SERVICE_ROLE_KEY=<local service_role key from supabase status>
```

Add `CRON_SECRET` and Discord variables only when testing those integrations. See [Environment variables](#8-environment-variables) for the complete table.

### 7.4 Apply the schema

```bash
npm run supabase:reset
```

This drops the local database, replays all 85 migrations in order, and runs the empty seed. It also deletes every local user account, including the one behind the Guardian password login; see section 10.7. It is the standard way to get a clean local schema. The first `supabase start` also applies migrations, but running reset makes the state explicit and reproducible.

If you change a migration locally, reset again. Do not edit an already-applied production migration; add a new numbered migration instead.

### 7.5 Run the app

```bash
npm run dev
```

Open `http://localhost:3000`.

Useful first checks:

1. `/` renders the hero and empty/real homepage cards without a server error.
2. `/events` and `/gallery` render empty states rather than fabricated content.
3. `/api/health` returns `{"status":"ok","database":"supabase","rls":"enforced"}` when Supabase is configured.
4. `/login` shows the Discord sign-in button. If Discord OAuth is not configured, the button may fail at the provider; the rest of the public site still renders.
5. `/admin` redirects or shows an access message until your account has the `admin` or `owner` role.

### 7.6 Create your first Guardian

1. Sign in once with Discord so Supabase creates the `auth.users` row and the `profiles`/`user_roles` rows.
2. Find your user id in Supabase Studio (`Authentication → Users`, or `select id from auth.users`).
3. In the SQL editor, grant the role:

```sql
insert into public.user_roles (user_id, role)
values ('<your-auth-user-uuid>', 'owner')
on conflict (user_id, role) do nothing;
```

4. Sign out and back in, or refresh; the header and `/admin` should now show Guardian access.

Alternatively, a Staff member can grant `admin` or `moderator` through `/admin/users`, and an existing Guardian can grant `owner`. The `BOOTSTRAP_ADMIN_DISCORD_IDS` variable in `.env.example` is **not read by the current application**; do not rely on it.

### 7.7 Stop and restart

```bash
npm run supabase:stop
npm run supabase:start
```

Stopping preserves the local database volume by default. `npm run supabase:reset` is the destructive clean-slate action.

### 7.8 If Docker is not available

You can use a hosted Supabase project instead:

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push
```

Then put the hosted project URL, anon key, and service-role key in `.env.local`, and set `NEXT_PUBLIC_SITE_URL=http://localhost:3000` for local development. Hosted projects require the same migrations and auth-provider configuration described in [Authentication and roles](#10-authentication-and-roles).

---

## 8. Environment variables

Variables are read at build time and/or runtime by Next.js. `NEXT_PUBLIC_*` values are embedded in the browser bundle and are public by definition. Everything else is server-only.

### 8.1 Core site and Supabase

| Variable | Required | Public? | Purpose |
|---|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | Strongly recommended | Yes | Canonical origin used for metadata, OAuth return links, Discord message URLs, and the proxy's allowed origin. On Vercel it falls back to the deployment host if unset, but set it explicitly in production. |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Yes | Supabase project URL. Local: `http://127.0.0.1:54321`. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Yes | Supabase anon/publishable key. Safe to expose only because RLS is enforced. |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes for full functionality | **No** | Service-role secret used by account deletion, gallery cleanup, official sync, Discord ingestion, and role sync. Bypasses RLS; server-only. |

Without Supabase variables, the app still renders many public pages with empty states and `/api/health` reports `unconfigured`. Mutations, account features, and admin features will not work.

### 8.2 Scheduled and Discord HTTP integrations

| Variable | Required | Public? | Purpose |
|---|---|---|---|
| `CRON_SECRET` | Yes for scheduled sync and reminders | **No** | Long random bearer secret. Vercel sends it to both cron routes; the Discord-role-sync route also requires it. |
| `DISCORD_EVENTS_SECRET` | Only for Discord ingestion | **No** | Bearer secret for `/api/discord/events` and `/api/discord/announcements`. The announcements bot also uses it. `/api/webhooks/discord` uses the same value in the `x-discord-secret` header. |
| `DISCORD_BOT_TOKEN` | Only for bots / role sync / membership gate | **No** | Bot token used by the scripts, role-command route, Discord role sync, and the sign-in membership check. The bot must be in `DISCORD_GUILD_ID`. Not a webhook URL. |
| `DISCORD_GUILD_ID` | Only for bots / role sync | **No** | Discord server (guild) id. |
| `DISCORD_ADMIN_ROLE_ID` | Only for role sync / role command | **No** | Discord role that maps to website `admin` (Staff) and authorises `/webrole`. |
| `DISCORD_OWNER_ROLE_ID` | Only for role sync / role command | **No** | Discord role that maps to website `owner` (Guardian) and authorises `/webrole`. |
| `DISCORD_COMMAND_SECRET` | Only for `/webrole` bot | **No** | Bearer secret trusted by `/api/discord/role-command`. |
| `DISCORD_CLIENT_ID` | Only for bots / local Supabase OAuth | **No** (not secret, but server config) | Discord application client id. Used by both bot scripts and `supabase/config.toml` for local Discord auth. The Next.js app does not read it directly. |
| `DISCORD_CLIENT_SECRET` | Only for local Supabase OAuth | **No** | Discord OAuth client secret for the local Supabase Discord provider. In production, store it in the Supabase dashboard, not necessarily in Vercel. |

### 8.3 Optional database tooling

| Variable | Required | Public? | Purpose |
|---|---|---|---|
| `SUPABASE_DB_URL` | No | **No** | Direct Postgres connection string for local tooling or scripts. The Next.js app does not read it. Do not use it in browser code. |

### 8.4 Temporary Guardian entrance

These are optional and should normally be disabled in production.

| Variable | Required | Public? | Purpose |
|---|---|---|---|
| `OWNER_LOGIN_ENABLED` | No | Build/runtime server | Set to exactly `true` (case-insensitive) to show the temporary Guardian password entrance. Any other value hides it. |
| `OWNER_ACCESS_PASSWORD` | If enabled | **No** | Short passphrase typed on `/login`. The server compares it with `crypto.timingSafeEqual` after a length check. |
| `OWNER_LOGIN_EMAIL` | If enabled | **No** | Email of the real Supabase account that will be signed in. |
| `OWNER_LOGIN_PASSWORD` | If enabled | **No** | Password of that real Supabase account. It never reaches the browser, but it is still a high-value secret. |

The temporary entrance exchanges the passphrase server-side for a normal Supabase session using `signInWithPassword`. Every subsequent request is still authorised through the normal role helpers and RLS. It is a bootstrap/recovery mechanism, not a separate permission system. Disable it (`OWNER_LOGIN_ENABLED=false`, remove the other values) after Discord staff access is working.

### 8.5 Variables that are not used

- `BOOTSTRAP_ADMIN_DISCORD_IDS` appears in `.env.example` but is not read anywhere in `src/`. It is a leftover from an earlier bootstrap idea.
- No `DATABASE_URL`, `NEXTAUTH_*`, Stripe, email-provider, or analytics variables are required. The app does not have those integrations.

### 8.6 Secret-handling rules

- Never commit `.env.local` or any file containing real keys.
- Never import `src/lib/supabase/admin.ts` from a Client Component or a file with `"use client"`. It is protected by the `server-only` package.
- Rotate `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `DISCORD_EVENTS_SECRET`, `DISCORD_BOT_TOKEN`, and `DISCORD_COMMAND_SECRET` if they appear in logs, screenshots, or chat.
- Use different Discord secrets for local and production.
- Treat the Supabase service-role key as a production database password, because it is effectively one.

---
## 9. Database, RLS, and storage

Supabase is the application's system of record. There is no ORM and no second database. The SQL migrations in `supabase/migrations/` are the authoritative schema: tables, enums, indexes, triggers, RPC functions, RLS policies, and storage bucket definitions all live there.

### 9.1 Migration model

- **85 migrations**, numbered `0001` through `0087`. Numbers `0017` and `0021` do not exist; the gaps are historical and harmless.
- `npm run supabase:reset` drops the local database, replays every migration in filename order, and runs the empty seed.
- For a hosted project, apply migrations with `npx supabase db push` after linking the project.
- Never edit a migration that has already run in production. Add a new number and make it safe to run on the existing data.
- The hosted dashboard can also run individual SQL files, but the CLI is preferred so the migration history stays consistent.

### 9.2 Tables

The current schema has **31 public base tables**. Some are active; a few are retained from earlier product directions. "Dormant" means the table and its policies still exist, but the current UI does not read or write it.

| Table | What it stores | Status / notes |
|---|---|---|
| `profiles` | One row per auth user. Active identity fields: display name, Sea of Thieves gamertag, avatar URL, avatar-roster opt-in, Discord id, time zone. Legacy columns from the old profile model remain but are no longer written by Settings. | Active; current writes go through `save_player_profile` |
| `profile_private` | Private player details: region, preferred language, platform, Twitch/YouTube URLs, stream-link visibility | Active; own-row select/insert/update |
| `user_roles` | Role grants (`owner`, `admin`, `moderator`, `member`), grantor, timestamp | Active; role keys are internal and intentionally unchanged |
| `user_consents` | Consent records for policy/contact choices | Dormant in current flows |
| `guides` | Long-form guide records | Dormant; no public guide routes remain |
| `announcements` | Community news posts in Markdown, author, status, cover image, pin/feature/sort flags | Active |
| `gallery_items` | Uploaded or linked media, moderation status, caption, tags, provider, storage path | Active |
| `crew_listings` | Crew-finder advertisements | Dormant; no public crew route remains |
| `crew_applications` | Applications to crew listings | Dormant |
| `events` | Community events: title, description, type, region, platform, schedule, location, Discord URL, cover media URL (direct image/GIF or video), capacity, crew settings, review/pin state | Active; the column is still named `image_url` |
| `event_hosts` | Additional hosts for events | Schema retained; current UI does not use it |
| `event_rsvps` | One RSVP per user/event: `going`, `maybe`, `cant_go` | Active |
| `event_registrations` | Committed solo registration per user/event: status (registered/waitlisted/cancelled), timestamps, waitlist time, `checked_in_at`, `checked_in_by` | Active |
| `event_crews` | Crew registration header: event, captain, name, status, timestamps | Active |
| `event_crew_members` | Crew roster rows: crew/event, user, main or substitute role, removal and check-in timestamps | Active |
| `notifications` | Private in-app notifications: kind, display-safe title/body/href, dedupe key, read timestamp | Active; own-row read/update only |
| `event_helpers` | Event-scoped helper assignment: status, permission enum array, invite/accept/revoke timestamps | Active |
| `event_helper_invites` | One-time invitation records: SHA-256 token hash, permissions, expiry, acceptance/revocation | Active; no direct client access |
| `reports` | Private reports against profiles, events, comments, gallery items, or announcements | Active |
| `moderation_actions` | Structured moderation history written by the report RPC | Active through SQL functions; not the same as `audit_log` |
| `audit_log` | Append-only audit of sensitive staff/Guardian actions plus helper and registration changes; structured before/after JSONB | Active |
| `official_updates` | Synced official Sea of Thieves news, source URL, image, featured/hidden flags | Active |
| `discord_events` | Events ingested from Discord, including external id and source metadata | Active |
| `discord_announcements` | Native Discord announcement/embed feed, images, attachments, message URL | Active |
| `discord_memberships` | Cached Discord guild membership per user: guild id, membership flag, checked time | Active; service-role writes, own-row read |
| `comments` | Event comments with `published`, `hidden`, or `removed` status | Active for events |
| `site_settings` | JSONB key/value settings: feature flags, Discord feed options | Active |
| `site_layout_config` | JSONB key/value layout settings: home order, nav order, kill switches | Partially active; see [Known gaps](#21-known-gaps-and-dormant-code) |
| `sync_state` | Last success/attempt timestamps and status for official sync sources | Active |
| `official_events` | Parsed official Event Hub records: recurrence, tier, status, artwork | Active |
| `official_event_exceptions` | Per-occurrence cancellations/skips for recurring official events | Active |

`partner_events` existed in an earlier migration and was replaced by `discord_events` in `0016_discord_events.sql`. Do not look for it in a fresh schema.

### 9.3 Row Level Security (RLS)

RLS is enabled on application tables. The browser uses the anon key and is therefore constrained by policy; the service-role key bypasses RLS and is used only in server code.

The policy model is:

- **Public read** for published/approved content and non-sensitive configuration. Anonymous visitors can read approved events, published announcements, approved gallery metadata, visible profiles, official updates/events, Discord feeds, and site settings.
- **Owner-scoped writes** for normal members: a user may insert or update their own profile, RSVP, comment, report, gallery submission, and event submission. Policies check `auth.uid()` rather than trusting a submitted user id.
- **Role-scoped writes** for Partners, Staff, and Guardians. Helper functions `is_moderator()`, `is_admin()`, and `is_owner_role()` are `security definer` functions with a pinned `search_path`.
- **Defence in depth** in route handlers: even when a policy would allow a write, the handler checks the required role and validates the payload.
- **Service-role paths** are limited to operations that genuinely need to bypass policy: account deletion, storage cleanup, external ingestion, official sync, and user listing.

#### Role helper precedence

| Function | Returns true for |
|---|---|
| `is_moderator()` | `moderator`, `admin`, or `owner` |
| `is_admin()` | `admin` or `owner` |
| `is_owner_role()` | `owner` only |
| `has_role(role)` | Exact role check for the current user |

> Naming trap: `is_owner(uuid)` is an older **row-ownership** helper (`auth.uid() = p_owner_id`), not the Guardian role check. The Guardian check is `is_owner_role()` / `is_owner_user(uuid)`. When reading SQL, do not confuse them.

### 9.4 Triggers and invariants

The database enforces several rules that the API also enforces. This matters because a crafted direct Supabase request should not be able to bypass the UI.

- **Event review is submit-first.** On insert, `guard_event_review_status()` forces `review_status = 'pending'` and `status = 'draft'`, even for privileged inserts. Only a Staff/Guardian review action may approve it.
- **Any content edit resets review.** Changing a title, description, schedule, location, image, capacity, and similar fields sets the event back to `pending`/`draft`. The editor must be reviewed again. This applies to Staff edits too.
- **Status-only changes do not reset review.** Unpublishing or republishing an already-approved event is allowed through the status endpoint.
- **Pin safety.** `guard_event_pin()` prevents featuring an event that is not both published and approved. It also clears invalid pin state.
- **Single featured event.** A partial unique index (or equivalent guard) allows at most one featured/pinned event at a time.
- **Gallery status changes are guarded.** A normal uploader cannot approve their own item; gallery review fields are restricted to Staff-and-above. Partners can still upload files directly.
- **Announcement deletion is author-scoped and Staff+.** The normal API and both Guardian master delete paths require the caller to be the author. Because Partners can author announcements but cannot pass the Staff+ guard, a Partner-authored post can be archived but not deleted; Staff/Guardians cannot delete another author's post either.
- **Profile timestamps** and most content `updated_at` columns are maintained by triggers.
- **New auth users** get a `profiles` row and a `member` role through `handle_new_user()`.

### 9.5 Key RPC functions

| Function | Purpose |
|---|---|
| `is_moderator()`, `is_admin()`, `is_owner_role()`, `has_role()` | Authorization checks used by RLS and route handlers |
| `admin_set_role(user_id, role)` | Privileged role change with last-owner protection |
| `sync_discord_member_role(discord_id, role)` | Maps a Discord member to a website role for the role bot/sync |
| `submit_report(...)` | Creates a report and any structured moderation record |
| `moderate_report(...)` | Resolves a report and writes moderation history |
| `assert_self_deletion_allowed()` | Refuses self-deletion when the caller is the only Guardian. It does not delete data; the auth-user cascade does that after the guard passes. |
| `log_admin_action(...)` | Writes an audit entry for Staff/Guardian actions |

### 9.6 Storage buckets

| Bucket | Visibility | Limit | Allowed types | Who writes |
|---|---|---|---|---|
| `avatars` | Private | 2 MiB | PNG, JPEG, WebP | Per-user folder policies; no current upload UI |
| `gallery` | Private | 50 MiB bucket cap | Bucket allows PNG/JPEG/WebP/GIF/AVIF/MP4/WebM; the upload route accepts JPEG/PNG/WebP up to 10 MiB and MP4/WebM up to 50 MiB | Partner+ through the gallery API; approved reads use signed URLs |
| `covers` | Public | 5 MiB | PNG, JPEG, WebP, GIF | Partner+ through `/api/content/image`; official artwork sync also writes here |
| `media` | Public | 5 MiB | PNG, JPEG, WebP, GIF | Any signed-in user through `/api/content/image`; used for event images |

Notes:

- Uploads go through a server route, not directly from the browser to Storage. The route checks the bucket, role, MIME type, and size before uploading with the service-role client.
- The `gallery` bucket is private. Approved items are read through signed URLs generated by `src/lib/m8/queries.ts` with a **7-day** lifetime. External gallery links do not use Storage.
- The `covers` and `media` buckets are public because their URLs are embedded in public pages and Discord messages. Do not put private material there.
- Deleting a gallery item also removes its stored object when the deleter is allowed to delete the row. Account deletion removes database rows; it does **not** currently sweep every private Storage object.
- Storage policies are a second layer. The upload route is the only intended write path, and it performs its own checks.

### 9.7 Backups and data safety

- Use Supabase's scheduled backups on the hosted project. The free plan's retention is limited; confirm the current plan before relying on it.
- Before a destructive migration, take a manual backup or snapshot.
- `supabase db reset` is local-only and destructive. Never point the CLI at production while running reset.
- There is no application-level "undo" for Guardian deletions. Treat master-control delete actions as permanent.

---

## 10. Authentication and roles

### 10.1 Display names versus internal keys

The community-facing role names were renamed for the site's pirate theme. The database enum and route checks deliberately keep the original keys to avoid a risky data migration.

| Displayed name | Internal key | Short description |
|---|---|---|
| **Guardian** | `owner` | Site owner / final authority |
| **Staff** | `admin` | Day-to-day administrator |
| **Partner** | `moderator` | Community moderator and content partner |
| **Pirate** | `member` | Signed-in community member |

When you see `requireOwner()`, `is_owner_role()`, `owner` in SQL, or `role = "owner"` in an API, it means **Guardian**. When you see `requireAdmin()`, it means **Staff or Guardian**. When you see `requireModerator()`, it means **Partner, Staff, or Guardian**.

### 10.2 Permission matrix

| Capability | Guest | Pirate | Partner | Staff | Guardian |
|---|---|---|---|---|---|
| Browse public pages | Yes | Yes | Yes | Yes | Yes |
| RSVP, comment, report | No | Yes | Yes | Yes | Yes |
| Submit a community event | No | Yes (pending) | Yes (pending) | Yes (pending) | Yes (pending) |
| Edit/delete own event | No | Yes | Yes | Yes | Yes |
| Submit an external gallery link | No | Yes (pending) | Yes (auto-approved) | Yes (auto-approved) | Yes (auto-approved) |
| Upload a gallery file | No | No | Yes | Yes | Yes |
| Moderate gallery links | No | No | No | Yes | Yes |
| Moderate comments and reports | No | No | Yes | Yes | Yes |
| Publish announcements | No | No | Yes | Yes | Yes |
| Review and approve events | No | No | No | Yes | Yes |
| Pin/feature an event | No | Request only (own event) | Request only (own event) | Request only | Yes (approve or direct) |
| Staff dashboard (`/admin`) | No | No | No | Yes | Yes |
| Manage users/roles | No | No | No | Yes, except Guardian | Yes, including Guardian |
| Master content and control pages | No | No | No | No | Yes |
| Kill switches and Discord settings | No | No | No | No | Yes |

Partners can hide comments and action reports even though they cannot approve events or access the Staff dashboard. That is intentional: moderation of community conduct is separated from event editorial approval.

### 10.3 Sign-in flow

1. A visitor opens `/login` and chooses **Continue with Discord**.
2. The browser is sent to Supabase Auth with the Discord provider.
3. Discord redirects back to Supabase's callback (`https://<project>.supabase.co/auth/v1/callback`).
4. Supabase redirects to the site's `/auth/callback?code=...&next=...`.
5. `/auth/callback` exchanges the code for a session, writes the auth cookies through the SSR client, and redirects to a safe internal `next` path.
6. `src/proxy.ts` refreshes the session on later requests so server-rendered pages see the user.

Logout is a POST to `/auth/logout`, which clears the Supabase session and redirects home.

### 10.4 New accounts

`handle_new_user()` runs after a row is inserted into `auth.users`. It creates:

- a `profiles` row with the Discord display name, avatar URL, and Discord id;
- a `user_roles` row with `member`.

No onboarding wizard is required. A new user can immediately edit their profile, RSVP, comment, report, and submit content. Profile settings expose the gamertag, avatar-roster opt-in, and private player details; the legacy `profiles.visibility` flag is retained in the schema but is not read or written by the current settings UI.

### 10.5 Discord OAuth configuration

For local Supabase, `supabase/config.toml` enables the Discord provider using `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET` from the environment that starts the CLI.

For a hosted project:

1. Create a Discord application and OAuth2 client.
2. Add the Supabase callback URL as an authorized redirect:

```text
https://<project-ref>.supabase.co/auth/v1/callback
```

3. In Supabase Dashboard → Authentication → Providers → Discord, enable the provider and paste the client id and secret.
4. In Authentication → URL Configuration, set the Site URL to the production origin and add redirect URLs:

```text
https://your-production-domain/auth/callback
http://localhost:3000/auth/callback
```

5. Set `NEXT_PUBLIC_SITE_URL` to the matching origin.

The app does not request Discord guild or message scopes for OAuth. Server membership is handled separately by the optional bots and role-sync endpoints.

### 10.6 Granting and changing roles

Roles are rows in `user_roles`, not a column on `profiles`. A user may hold `member` plus one elevated role. `admin_set_role` removes existing non-member roles and inserts the new one, so a user effectively has one elevated role at a time.

Rules enforced by `admin_set_role`:

- A Guardian can grant any role, including Guardian.
- Staff can grant Partner, Staff, or Pirate, but cannot grant Guardian or modify a Guardian account.
- The last Guardian cannot be demoted. This prevents an accidental lockout.
- Every successful change writes an `audit_log` row.

To bootstrap the first Guardian, use the SQL in [Create your first Guardian](#76-create-your-first-guardian). After that, use `/admin/users`.

### 10.7 Temporary Guardian password entrance

`/login` can show a second form when `OWNER_LOGIN_ENABLED=true`. It asks for `OWNER_ACCESS_PASSWORD`; the server compares it with `crypto.timingSafeEqual` (after a length check), rate-limits attempts to **5 per 15 minutes per forwarded IP**, and then signs in with `OWNER_LOGIN_EMAIL` / `OWNER_LOGIN_PASSWORD`.

Important details:

- The real account password is never sent to the browser, but it is a server secret. Treat it like the service-role key.
- The signed-in user still needs the `owner` role in `user_roles`; the passphrase does not magically grant the role.
- This path exists for bootstrap and recovery when Discord OAuth is unavailable. Leave it disabled in normal operation.
- If `OWNER_LOGIN_ENABLED` is unset or anything other than `true`, `/login` does not render the form and the action refuses to run.

### 10.8 Session and authorization behaviour

- Sessions are cookie-based and refreshed by the proxy.
- Server helpers re-check the database role on every protected request. A stale UI cannot preserve access after a role is removed.
- API handlers distinguish `401` where a route explicitly checks for a user, `403` where a role/ownership guard rejects, `429` for rate limits, and `503` when Supabase or the service-role client is not configured. Some guarded routes return `403` for an anonymous caller as well; the route code is the exact contract.
- RLS remains the final backstop. A role check in a route handler is not a substitute for policy coverage.

---
## 11. How each feature works

This section walks through the product behaviour in the order a visitor encounters it. The goal is that you can predict what the code will do before opening a file.

### 11.1 Home page

The homepage is a fixed, bespoke composition in `src/components/home/home-page.tsx`. It is not a generic section builder, and the saved `home_sections` order in `site_layout_config` is **not consumed** by the current homepage. Navigation order is consumed; homepage section order is not.

What renders, top to bottom:

1. **Hero** — a full-bleed moonlit shore image (`public/media/sot-moonlit-shore.png`), the site promise, primary/secondary calls to action, and an unofficial-fan-community status line.
2. **Community event carousel** — built from pinned/featured community events, live events, upcoming events, Discord-sourced partner events, and official event occurrences. Each slide links to its detail page or source. If there is nothing to show, the section does not invent a slide.
3. **Triptych** — three cards: the current/next live event, the latest official in-game update/news, and a regional clock that makes the Asia-wide time spread legible.
4. **Community news card** — the latest published announcement with a link to `/announcements`.
5. **Gallery strip** — a small set of approved gallery items with a link to the full gallery.

The hero is a static image, not a video. Video files and a cinematic section system exist in the repository from an earlier design, but they are not mounted in the current homepage.

### 11.2 Community events

#### Creating an event

Any signed-in Pirate can open `/events/new` and submit an event. The form captures:

- title (120 characters max);
- description (800 characters max);
- event format;
- region (free text, 80 max);
- platform (free text, 80 max);
- host time zone (IANA name);
- start date/time and optional end date/time;
- location (120 max);
- optional Discord event URL;
- optional image URL (uploaded through the shared media uploader);
- optional attendance cap (1–500).

Start and end are converted from the host's chosen zone to UTC before storage. An end time must be after the start time. The API generates a readable slug plus a short random suffix.

#### Review lifecycle

Community events are **submit-first, publish-later**:

1. The insert is forced by trigger to `status = 'draft'` and `review_status = 'pending'`.
2. The event is visible to its author and to Staff, not to the public.
3. Staff open `/admin/events`, inspect the submission, and either approve or reject it.
4. Approving sets `review_status = 'approved'` and `status = 'published'`. Rejecting records the rejection and leaves it out of public lists.
5. If the author edits any content field, the trigger resets the event to `pending`/`draft`. It must be reviewed again. Staff edits reset it too, because the trigger does not trust the actor.
6. Staff can later change status to `draft`, `published`, `cancelled`, or `completed` through `/api/events/[id]/status`; this only works on an already-approved event and does not reset the review decision.
7. The author or Staff may delete the event. Staff deletions are audit-logged.

#### Pinning and featuring

Only one event can be featured at a time. The flow is intentionally asymmetric:

- A Guardian can pin or unpin an approved, published event directly.
- An author or Staff member can **request** a pin or unpin. The request is stored on the event (`pin_request_status`, `pin_requested_pin`, `pin_requested_by`, timestamps).
- A Guardian approves or rejects the request. Approving resolves the request and applies the pin.
- The requester can cancel their own pending request; a Guardian can cancel any pending request.
- The database trigger rejects a feature change on an event that is not both published and approved, and a partial unique index keeps the featured set to one.

#### Cover media (upload or direct link)

The event form has two cover modes:

- **Upload** sends a JPEG, PNG, WebP, or GIF (5 MiB maximum) through `/api/content/image` into the public `media` bucket. The stored value is the public Storage URL.
- **Paste link** accepts a direct HTTPS URL whose path ends in a supported image or video extension: JPEG, PNG, WebP, GIF, MP4, WebM, OGV/OGG, or M4V. The normalized URL is stored in `events.image_url`; the file is not copied to Storage.

The URL validator rejects plain `http:`, credentials in the URL, `javascript:`/`data:`/`ftp:`, provider pages such as YouTube and Vimeo, and extensionless links. The one development exception is the local Supabase origin (`http://127.0.0.1:<port>` or `http://localhost:<port>`), so locally uploaded covers still validate. This is **direct media only**; there are no YouTube/Vimeo/Streamable iframes.

Rendering behavior:

- Event cards and the hidden/approved preview use `EventCover`. Images render as `<img>`; videos render as a muted, looping, non-autoplay `<video preload="metadata">`. Cards do not autoplay a grid of videos.
- The event detail page shows the cover above the status row; video covers get native controls.
- The home featured slider still accepts only image covers. A video cover falls back to `/media/sot-horizon.jpg` there.
- Discord notification embeds send the cover only when it is an image. A video URL is not sent as an embed image.

Deleting or replacing an event cover cleans up only project-owned `media` objects; external URLs return no cleanup warning. Replacing an uploaded cover removes the old object only after the update commits and no other event still references it.

#### Discovering events

`/events` supports list and calendar-style views. Filters include event type, region, platform, a specific date, and upcoming/past. Public queries only see `status = 'published'` and `review_status = 'approved'`.

On a detail page a signed-in Pirate can RSVP `going`, `maybe`, or `cant_go`, and comment. The aggregate attendee count is public. RLS exposes individual RSVP identities only to the viewer, the event's host, and Staff (admin/owner), not as a public attendee list. Event times are stored in UTC and formatted in the viewer's selected zone.

#### Registration and deletion

When an event has registration_closes_at, the detail page uses committed registration instead of RSVP. Members register, withdraw, and reinstate; withdrawal is an UPDATE to cancelled, never a row delete. Capacity, duplicate, and deadline checks run in the database. Organizers and Staff can correct a registration after the deadline, and every state change is audited with before/after values.

A Sea of Thieves gamertag is required on the profile and is enforced again in the database before solo or crew registration, including waitlist entry. Public event rosters show the display name, gamertag, opt-in avatar, status, and crew name/role only. Email, Discord identity, region, platform, streaming links, and other private profile fields are never exposed on a roster or in a notification. The organizer roster export contains display name, gamertag, crew, role, status, and check-in time in every download. A separate Contact details sheet is included only for the event creator or Staff/Guardian; it contains verified email, Discord username, region, platform, preferred language, status, and crew, never Discord IDs, phone numbers, addresses, or payment data. Helpers receive the roster without that sheet.

When a capacity-limited event is full, solo registration and whole-crew registration join a FIFO waitlist. Waitlisted entries do not appear on the public roster and do not consume capacity. A cancellation, crew withdrawal, member departure, or capacity increase promotes the next eligible solo pirate or whole crew. Promotion stops after the registration deadline; leaving the waitlist remains allowed. The event workspace lets organizers promote or remove waitlisted entries manually.

Registration, waitlist, promotion, cancellation, deadline reminder, and event-start reminder messages are written to `public.notifications` by database triggers and the daily reminder job. Event submission, Staff review request, approval, and rejection messages are written by the event review trigger. Gallery approval messages are written when a pending link moves to approved. The website shows a confirmation panel immediately and the private inbox at `/notifications`; the profile avatar shows a small unread dot, and the account menu shows the unread count. Notification rows contain only display-safe text, and a member can only read or mark their own rows. Reminders, review messages, and gallery approvals are deduplicated per event or item and recipient/kind.

Organizers with `manage_registrations` can download an organizer workbook (`.xlsx`) from the event workspace, with a roster CSV as the secondary format. The route checks permission server-side, writes the audit entry before returning the file, and refuses the download if the audit cannot be recorded. The workbook has Event summary, Solo registrations, Crew registrations, and Waitlist sheets; Contact details appears only for the event creator or Staff/Guardian. Text cells are written as inline strings so formula-like names stay inert. CSV output uses the same roster columns and neutralises formula prefixes.

#### Community workspace and helper permissions

`/community` is a signed-in workspace for events the viewer created or actively helps with. There is no member search or public helper directory. An organizer creates a one-time invitation link from the event workspace; the raw token is shown once and only its SHA-256 hash is stored. The link expires after seven days and can be revoked before it is used. Accepting it creates an event-scoped helper assignment, never a global role.

This phase provides real tools for two permissions only: `manage_registrations` (roster, status correction, and check-in) and `manage_helpers` (invite, revoke, and change helper permissions). The other three permissions — `manage_rounds_matches_scores`, `manage_announcements`, and `export_event_data` — can be stored and audited but have no feature yet. A helper manager cannot grant `manage_helpers` or any permission they do not personally hold, cannot change their own assignment, and cannot change another helper manager. Only the event creator or Staff can do those things.

A revoked helper loses event and roster access immediately. Registration corrections and check-ins record the actor identity, actor role, and structured before/after values. Audit writes happen in the same database transaction, so a failed audit insert rolls back the helper or registration change. Being a helper grants no review power, and an event creator cannot approve or reject their own event even if they are Staff; the API, UI, and a database trigger all enforce the self-approval rule.

Deletion behavior is intentional but limited:

- Deleting an event removes its registration rows.
- Deleting a user account removes that user's registration rows.
- Audit records remain after deletion; the audit log is append-only.
- Account deletion deletes the auth user; foreign-key cascades remove that user's registrations and crew-member rows. Audit rows remain. This is a limitation to review before relying on deletion as a long-term historical-roster retention policy.

#### Event formats

The picker in `src/lib/content/site-config.ts` and the Zod enum in `src/lib/event/validation.ts` now list the same eight values, and all eight exist in the `public.event_type` enum. Before they were aligned, choosing **Fight Nights** or **Last Ship Standing** returned `invalid_input`. The two newer values reached the database enum in migration 0033 but were missed in the validator.

If you add a format, change all three: the picker, the Zod enum, and a migration.

### 11.3 Official Sea of Thieves events

The official event countdown is independent of community content. It is populated by `src/lib/official/event-sync.ts` from the official Event Hub and shown even when the community calendar is empty.

The pipeline:

1. Fetch the official Event Hub page through the shared official fetcher (direct HTML, then the read-only text proxy as fallback).
2. Parse event panels into `official_events`: name, category, description, source URL, artwork, tier (`headline` or `ambient`), status (`verified`, `unverified`, `cancelled`), and a recurrence rule.
3. Store cancellations/skips separately in `official_event_exceptions` so a recurring series can omit one occurrence without losing the series.
4. Expand weekly/daily rules over a 120-day window at read time (`src/lib/official/schedule.ts`), not by creating hundreds of database rows.
5. Decide `live`, `starting_soon`, `upcoming`, or `completed` using UTC. An event with no published end is treated as a 2-hour window for the live badge only; that assumed end is never displayed as a real end time.
6. Special case: an official "Fight Nights" weekly event with no duration is treated as a 24-hour occurrence, matching the official listing.
7. Copy artwork into the public `covers` bucket when possible, so the homepage does not depend on a hotlink. If the copy fails, the original official image URL is retained.

Official events are read-only on this site. They are not editable community events, and they do not enter the Staff review queue.

### 11.4 Announcements, official news, and Discord announcements

There are three distinct news surfaces. Do not confuse them:

| Surface | Source | Written by | Stored in |
|---|---|---|---|
| Community announcements | This site | Partner, Staff, Guardian | `announcements` |
| Official news | seaofthieves.com | Sync job; Staff+ can feature/hide/edit title/summary via API (UI is Guardian-only) | `official_updates` |
| Discord announcements | A Discord channel | Imported by bot/webhook | `discord_announcements` |

#### Community announcements

- `/announcements` lists published posts; `/announcements/[id]` renders the body.
- Bodies are Markdown rendered by `react-markdown` with `remark-gfm`. Raw HTML is not enabled, so a post cannot inject `<script>` or arbitrary markup through the Markdown renderer.
- Schema: title 140, category 60, body 10,000, optional cover image URL, pinned boolean, status `draft` / `published` / `archived`.
- Partner-and-above can create and edit. The create route rate-limits to 20 per hour using the `guideCreate` bucket.
- Publishing posts a Discord embed when an outgoing webhook is configured and `discordAutoPost` is on. The same happens when an existing draft is published via edit.
- Announcement deletion is deliberately narrow: DELETE requires Staff+ **and** authorship. A Partner author can archive but not delete; Staff/Guardians cannot delete another author's post through the normal endpoint or either master path.
- Pinned announcements are ordered first on the announcements page. `sort_order` and `is_enabled` also exist for master-control ordering/visibility.

#### Official news

- The sync stores up to 20 items per run and enriches up to 12 with article metadata/images.
- Source preference: official RSS → official news HTML → `r.jina.ai` read-only text proxy.
- Deduplication is by external id/slug derived from the official URL.
- Sync writes only its own columns. A later sync does not overwrite the Staff-controlled `featured` and `hidden` flags, and it preserves a previously stored image when a new parse has none.
- Staff+ can feature, hide, or lightly edit the title/summary through `/api/admin/official-updates`, but the only UI for it is the Guardian-only `/admin/control`. Staff currently have API-only access.
- A failed run does not delete existing rows. `sync_state` keeps the last successful timestamp visible so the UI can say how fresh the data is.

#### Discord announcement feed

- A bot or webhook posts messages/embeds into `discord_announcements` through `/api/discord/announcements`.
- The website reads this as a read-only feed on `/announcements`; the homepage shows the latest community announcement instead.
- It is not the same as the outbound webhook. One imports Discord messages; the other sends website content to Discord.

### 11.5 Gallery

The gallery accepts two kinds of content: external links and direct file uploads.

#### External links

Any signed-in user can submit a link. The server's `parseGalleryLink()` performs pure URL validation; it does **not** fetch the remote page or call a provider API.

Supported:

- YouTube: `youtube.com/watch?v=...`, `youtu.be/...`, Shorts, live, embed, and `youtube-nocookie.com` variants. Embeds use the privacy-enhanced `youtube-nocookie.com` domain.
- Vimeo: numeric video ids.
- Streamable: normal and `/e/` links.
- Direct images: `.avif`, `.gif`, `.jpe`, `.jpeg`, `.jpg`, `.png`, `.webp`.
- Direct videos: `.mp4`, `.webm`, `.ogv`, `.ogg`.

Rejected: non-HTTP(S) schemes, URLs with embedded credentials, `localhost`, `.local`, `.internal`, private/link-local IPv4 ranges, and arbitrary pages that are not a known provider or direct media file. Links are capped at 2,000 characters.

#### Direct uploads

Only Partner, Staff, or Guardian can upload a file. The uploader uses `FormData`, checks the bucket and role, checks MIME type and size, verifies magic-byte signatures for images/videos, uploads with the service-role client, and writes a gallery row.

- Maximum 10 MiB for images, 50 MiB for videos (the bucket itself allows up to 50 MiB).
- Images: PNG, JPEG, WebP. Videos: MP4, WebM.
- The `gallery` bucket is private. Approved files are displayed through 7-day signed URLs.
- The caption is limited to 240 characters and alt text to 250; alt text is required.

#### Moderation

- A normal member's link starts as `pending`.
- Partner-and-above links and uploads are auto-approved.
- Staff and Guardians review pending link submissions at `/admin/gallery` and set `approved` or `rejected`. Provider videos play inline, so a reviewer does not need a second tab.
- Only approved items appear publicly.
- The uploader or a Staff/Guardian can delete an item. Deleting a stored file also removes the object from the `gallery` bucket.
- Gallery items can be reported like other content.

### 11.6 Comments and reports

**Comments** currently attach only to events. `GET /api/comments?targetType=event&targetId=<uuid>` returns published comments. A signed-in user can post up to 30 comments per hour, each up to 1,200 characters. Partner-and-above can set a comment to `hidden` or `removed`; RLS prevents normal users from changing status.

**Reports** are private submissions against a profile, event, comment, gallery item, or announcement. The reason is required (160 max), details are optional (500 max), and the rate limit is 8 per hour. RLS lets a reporter read and delete their own report while it is `open`, but there is no dedicated withdraw button in the current UI. Partner-and-above see the queue and resolve reports with an action (`approve`, `reject`, `remove`, `warn`) and a note; the `moderate_report` RPC writes the corresponding moderation history.

Reports are not public, and the reported person is not told who filed the report.

### 11.7 Profiles, settings, time zones, and account deletion

`/profile` is the signed-in user's own **read-only profile summary**. `/settings` contains the editable identity form and account controls.

Editable fields in the current Settings form:

- display name (2–64 characters after whitespace normalization);
- Sea of Thieves gamertag (optional here; required before solo/crew registration);
- avatar roster visibility (off by default);
- country/region (80);
- preferred language (35);
- platform (`xbox`, `playstation`, `pc_steam`, `crossplay`, or `other`);
- Twitch URL (`https://twitch.tv/<name>`);
- YouTube URL (`https://youtube.com/...` or `https://youtu.be/...`).

The save path is `ProfileSettingsForm` → `PATCH /api/profile` → `save_player_profile`. The server normalizes whitespace and the gamertag, validates the platform and stream links, and returns the persisted profile.

Not editable and not submitted by this form:

- Discord avatar URL and Discord id (set from the OAuth identity; the database guard blocks changing `discord_id`);
- `stream_links_public` (dormant: the read-only row was removed from `/profile`, and no UI or RPC argument changes it, so it remains at its default `false` unless changed directly in SQL);
- the legacy `bio`, `languages`, `playstyle`, `social_links`, `crew_name`, `crew_role`, and `visibility` columns from the pre-0065 profile model. They remain in the schema, but current settings do not read or write them.

There is no public member directory or `/u/[id]` profile page. Avatar-roster visibility controls whether a gamertag and avatar appear on an event's public roster, not a browsable profile directory.

Saving uses a 20-second client fetch timeout and always clears the pending state. The form validates a normalized copy but submits the raw form strings: the schema turns blank optional fields into `null`, while the API input contract expects strings. The API also treats `null` as blank, so a payload produced by the normalizer remains valid. This prevents the `Invalid input: expected string, received null` failure when the gamertag, region, language, platform, Twitch, or YouTube fields are left empty. If the RPC commits but the follow-up readback fails, the API returns a success-with-warning body (`profile: null`) instead of a false 500, and the form tells the user to reload. The server-normalized values are applied back to the form after a normal save.

#### Time zones

- Default: **UTC**, always, regardless of the browser's own zone. The browser zone is never silently applied.
- 15 supported zones: UTC, Bangladesh, Singapore, Kuala Lumpur, Bangkok, Jakarta, Manila, Ho Chi Minh City, Shanghai, Hong Kong, Taipei, Seoul, Tokyo, Kolkata, Dubai.
- The choice is stored in the `sot_tz` cookie (percent-encoded), mirrored in `localStorage`, and saved to `profiles.timezone` for signed-in users.
- The server reads the cookie first, then the signed-in profile on a first visit, then falls back to UTC.
- Formatting always goes through `Intl.DateTimeFormat` with an IANA zone; no fixed offsets are hardcoded. This keeps daylight-saving transitions correct.

#### Account deletion

`/api/account/delete` requires a signed-in session and the exact JSON body `{"confirm":"DELETE"}`. It is rate-limited to 3 attempts per hour.

The order is deliberately fail-safe:

1. Authenticate, rate-limit, and check the confirmation word.
2. Create the service-role client and preflight `auth.admin.getUserById`. Missing configuration or an unreachable Admin API stops here, before any app data is touched.
3. Call `assert_self_deletion_allowed()`. It takes a transaction advisory lock and raises `last owner cannot delete their account` when the caller holds the only `owner` role.
4. Delete the `auth.users` row with the service-role client. Foreign keys cascade to `profiles` and the caller's dependent app rows. A `before delete` trigger on `user_roles` refuses to remove the last `owner` row, so two owners who pass the RPC at the same moment cannot both cascade away; the second auth deletion rolls back.
5. Best-effort audit insert and sign-out.

The old `delete_my_account()` RPC was dropped in migration `0075`. The app no longer deletes the profile first, so a failed auth deletion leaves the account intact instead of orphaning it.

Limitations:

- The route cannot sweep every private Storage object. The gallery delete path removes individual files, but account deletion does not enumerate the `gallery` bucket.
- Reports and audit logs may retain minimal records needed for safety or legal obligations; review the privacy page for the public-facing wording.
- Deletion is irreversible. There is no soft-delete grace period.
- A Guardian who is the only owner must promote or add another Guardian before deleting their account. This is intentional and tested by pgTAP.

### 11.8 Voyage tools

`/tools` is a browser-local pre-sail checklist. It does not require an account and does not write to Supabase. State lives in `localStorage`; clearing site data resets it. It is intentionally a small utility, not another account surface.

### 11.9 Staff and Guardian areas

| Page | Access | What it does |
|---|---|---|
| `/admin` | Staff+ | Dashboard: counts, recent content, review shortcuts |
| `/admin/events` | Staff+ | Community event review queue; approve/reject and inspect submissions |
| `/admin/announcements` | Partner+ | Announcement list and editor |
| `/admin/gallery` | Staff+ | Gallery moderation queue (links only) |
| `/admin/reports` | Partner+ | Private report queue and resolution |
| `/admin/users` | Staff+ | Member list, role assignment, Discord identity |
| `/admin/settings` | Staff+ | Audit log viewer (most recent 200 entries) |
| `/admin/master` | Guardian | Master content browser: events, announcements, gallery, comments, official updates; bulk edit/delete |
| `/admin/control` | Guardian | Feature flags, Discord settings, sync controls, kill switches, destructive actions |

The master content API is allowlisted per table in `src/lib/admin/content.ts` and cannot write arbitrary columns. Deletes are available through that API and through `/api/admin/control/delete`; both enforce the announcement-author rule.

### 11.10 Discord integration

Discord is optional. The public site works without it, but without Discord OAuth nobody can sign in.

#### Outbound (website → Discord)

- The webhook URL is stored in `site_settings.discord.outgoingWebhookUrl` and edited by a Guardian in `/admin/control`. It is not an environment variable.
- When `discordAutoPost` is true, the site posts a brass-accented embed for newly published announcements and approved events.
- Failures are logged and swallowed. A Discord outage never blocks the database write that triggered the notification.
- The embed footer identifies the site as an unofficial fan community.

#### Inbound (Discord → website)

| Endpoint | Auth header | Purpose |
|---|---|---|
| `/api/discord/events` | `Authorization: Bearer $DISCORD_EVENTS_SECRET` | Upsert Discord events into `discord_events` |
| `/api/discord/announcements` | `Authorization: Bearer $DISCORD_EVENTS_SECRET` | Upsert channel messages/embeds into `discord_announcements` |
| `/api/webhooks/discord` | `x-discord-secret: $DISCORD_EVENTS_SECRET` | Combined ingress for bot payloads |
| `/api/discord/role-command` | `Authorization: Bearer $DISCORD_COMMAND_SECRET` | Apply a role change requested by the `/webrole` bot |

#### Bots

Two optional `discord.js` scripts live in `scripts/` and are run as separate long-lived Node processes, not as part of the Next.js deployment.

| Script | Command | What it does |
|---|---|---|
| `discord-webrole-bot.mjs` | `npm run bot:webrole` | Registers a `/webrole` slash command. A member chooses Owner/Admin/Member; the bot calls the protected role-command endpoint, which checks the caller's Discord roles. |
| `discord-announcements-bot.mjs` | `npm run bot:announcements` | Watches configured Discord channels and forwards their messages/embeds to the website's Discord feed using the service key and HTTP ingestion secret. It does not import Discord scheduled events. |

Bot requirements: `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`, the relevant role ids, and a reachable `NEXT_PUBLIC_SITE_URL`. Invite the bot with only the permissions it needs: guild membership visibility for `/webrole`, and View Channels + Read Message History for `/sotafeed`. `/webrole` changes the **website** role, not the Discord role, so it does not need Manage Roles. Keep bot processes on a host that can stay online; Vercel serverless functions are not a bot host.

#### Role sync

`/api/cron/sync-discord-roles` (cron secret only) walks every guild member and maps:

- Discord owner role → website `owner` (Guardian);
- Discord admin role → website `admin` (Staff);
- everyone else → website `member` (Pirate).

Consequences: Discord has no Partner role, so the sync cannot infer one. It reads the current website roles first and skips anyone who is a Partner, rather than demoting them to Pirate. Everyone else follows the mapping above. It only runs when you call it; it is not in `vercel.json`, so it needs an external scheduler or a manual trigger. Use it only if Discord roles are the source of truth for Staff/Guardian.

### 11.11 Official content sync and scheduling

There are two scheduled jobs in `vercel.json`:

```json
{ "path": "/api/cron/official-news", "schedule": "0 3 * * *" }
{ "path": "/api/cron/event-reminders", "schedule": "0 9 * * *" }
```

The official-content job runs daily at **03:00 UTC** and performs, sequentially:

1. Official news sync (`official_updates`).
2. Official Event Hub sync (`official_events` + exceptions).

They are sequential on purpose to avoid hammering the upstream source. The route exports `maxDuration = 60`. It returns `200` if either sync succeeds and `502` if both fail; the JSON body reports each result plus `sync_state`.

Auth and kill switch:

- Vercel sends `Authorization: Bearer $CRON_SECRET` when `CRON_SECRET` is configured.
- A Staff/Guardian session can also invoke it manually.
- If invoked with the cron secret, `officialSync` must be true or the route returns `503 official_sync_disabled`. A Staff session bypasses this switch so an operator can recover after an upstream problem.
- `/api/cron/sync-partner` is a legacy news-only alias. It is not scheduled; it accepts the cron secret or Partner+.
- `/api/sync/official-sot` is the manual news-only button endpoint, Staff+ or cron.

The reminder job runs daily at **09:00 UTC**. It calls `queue_event_reminders`, which inserts one deadline reminder and one event-start reminder per active registration or crew member whose event falls inside the next 24 hours. A unique dedupe key per event, member, and kind makes repeat runs safe. The route requires the same `CRON_SECRET` bearer header and exports `maxDuration = 30`.

---

## 12. Pages and routes

There are currently **38 page routes** and **51 API route files**. The table groups pages by audience.

### 12.1 Public discovery

| Path | Access | Purpose |
|---|---|---|
| `/` | Public | Composed homepage |
| `/about` | Public | Community story, pillars, how to join |
| `/events` | Public | Event list/calendar with filters |
| `/events/[id]` | Public | Event detail, countdown, RSVP, solo/crew registration, waitlist, comments |
| `/announcements` | Public | Community news, official headlines, Discord feed |
| `/announcements/[id]` | Public | Announcement detail with Markdown |
| `/gallery` | Public | Approved gallery grid |
| `/gallery/[id]` | Public | Media detail/player |
| `/tools` | Public | Browser-local voyage checklist |

### 12.2 Signed-in community pages

| Path | Access | Purpose |
|---|---|---|
| `/events/new` | Signed-in | Submit a community event (always pending) |
| `/events/manage` | Signed-in | Manage your submitted events |
| `/events/[id]/edit` | Author or Staff+ | Edit an event; content edits return it to review |
| `/announcements/new` | Partner+ | Write/publish/archive an announcement |
| `/announcements/[id]/edit` | Partner+ | Edit an announcement |
| `/gallery/upload` | Signed-in | Submit a link; Partner+ can upload files |
| `/report` | Signed-in to submit | Report content; accepts a target from the query string |
| `/profile` | Signed-in | Read-only profile summary; edit identity fields at `/settings` |
| `/settings` | Signed-in | Edit identity fields, review privacy notes, and delete the account |
| `/notifications` | Signed-in | Private in-app notification inbox; avatar unread dot and account-menu count, mark one or all read |
| `/join-discord` | Signed-in | Join the community Discord and verify guild membership |
| `/community` | Event creator or active helper | Event workspace: roster, waitlist, check-in, organizer `.xlsx` workbook, roster CSV, helpers, and invitations where permitted |
| `/community/events/[id]` | Event creator or active helper | One event's community workspace |
| `/community/invite/[token]` | Signed-in holder of a valid link | Preview and accept a one-time helper invitation |

### 12.3 Authentication and policies

| Path | Access | Purpose |
|---|---|---|
| `/login` | Public | Discord sign-in; optional temporary Guardian form |
| `/privacy` | Public | Privacy policy and data practices |
| `/terms` | Public | Terms of use |
| `/conduct` | Public | Community code of conduct |
| `/security` | Public | Security reporting guidance |
| `/data-request` | Public | How to request/export/delete data |

`/auth/callback` and `/auth/logout` are route handlers, not pages. They handle the OAuth exchange and logout POST.

### 12.4 Staff and Guardian pages

| Path | Access | Purpose |
|---|---|---|
| `/admin` | Staff+ | Staff dashboard |
| `/admin/events` | Staff+ | Event review queue |
| `/admin/users` | Staff+ | User/role management |
| `/admin/settings` | Staff+ | Audit log viewer |
| `/admin/announcements` | Partner+ | Announcement management |
| `/admin/gallery` | Staff+ | Gallery moderation queue (links only) |
| `/admin/reports` | Partner+ | Report queue |
| `/admin/master` | Guardian | Master content browser/editor |
| `/admin/control` | Guardian | Site settings, Discord, sync, kill switches |

---
## 13. API reference

The routes in this section are same-origin JSON endpoints under `/api`. Mutations require a session cookie unless stated otherwise. Error responses use a short machine-readable `error` string, for example `{"error":"forbidden"}`.

Auth shorthand used below:

- **Public** — no session required.
- **Signed-in** — any authenticated Pirate.
- **Partner+** — Partner, Staff, or Guardian.
- **Staff+** — Staff or Guardian.
- **Guardian** — Guardian only.
- **Cron** — `Authorization: Bearer $CRON_SECRET`.
- **Discord secret** — the specific bearer/header secret named in the row.

| Method | Route | Auth | Purpose / notes |
|---|---|---|---|
| `POST` | `/api/account/delete` | Signed-in | Delete the caller's app data and auth user. Body must be `{"confirm":"DELETE"}`. Limit 3/hour. |
| `GET` | `/api/admin/audit` | Staff+ | Latest 200 audit-log entries. |
| `GET`, `PATCH`, `POST`, `DELETE` | `/api/admin/content` | Guardian | Master content API for `events`, `announcements`, `gallery_items`, `comments`, `official_updates`. `POST` is bulk edit/delete. Allowlisted columns only. Announcement deletes are still limited to the Guardian's own posts. |
| `GET`, `PUT` | `/api/admin/control` | Guardian | Read/update feature flags, Discord settings/webhook/feed channels, and the stored home section order. Kill switches live in `/api/admin/layout`. |
| `POST` | `/api/admin/control/delete` | Guardian | Permanent delete of a supported content row; announcement deletion still limited to the Guardian's own posts. |
| `GET`, `POST` | `/api/admin/events` | Staff+ | `GET` the review queue; `POST` an approve/reject decision. Approval publishes and optionally posts to Discord. |
| `GET`, `PUT` | `/api/admin/layout` | Guardian | Read/update `site_layout_config` (home order, nav order, kill switches). |
| `GET`, `PATCH` | `/api/admin/official-updates` | Staff+ | List synced official updates; feature/hide/edit title and summary. |
| `GET` | `/api/admin/people` | Staff+ | Up to 200 profiles with roles and Discord metadata. |
| `POST` | `/api/admin/reports` | Partner+ | Resolve a report via `moderate_report`. Body: report id, status, action, note. |
| `POST` | `/api/admin/roles` | Staff+ (Guardian for Guardian) | Grant a role through `admin_set_role`. Staff cannot touch Guardian accounts or grant Guardian. |
| `POST` | `/api/announcements` | Partner+ | Create/publish/archive an announcement. Limit 20/hour. Posts to Discord on publish. |
| `PATCH`, `DELETE` | `/api/announcements/[id]` | PATCH Partner+; DELETE Staff+ and author only | Edit any announcement (Partner+); delete only your own, and only if you are Staff+. A Partner author cannot delete. |
| `GET`, `POST` | `/api/comments` | Public / Signed-in | List published event comments; create a comment (30/hour). |
| `PATCH` | `/api/comments/[id]` | Partner+ | Set comment status to `published`, `hidden`, or `removed`. |
| `POST` | `/api/community/events/[id]/helper-invites` | Creator or helper with `manage_helpers` | Create a one-time helper invitation; the raw URL is returned once. Limit 10/hour. |
| `DELETE` | `/api/community/events/[id]/helper-invites/[inviteId]` | Creator or helper with `manage_helpers` | Revoke an unused invitation. |
| `PATCH` | `/api/community/events/[id]/helpers/[userId]` | Creator or helper with `manage_helpers` | Change a helper's status or permissions within the manager's own grant limits. Limit 30/hour. |
| `PATCH` | `/api/community/events/[id]/registrations/[userId]` | Creator or helper with `manage_registrations` | Correct registration status or check an attendee in. Limit 60/hour. |
| `GET` | `/api/community/events/[id]/export` | Creator or helper with `manage_registrations` | Download the organizer workbook (`.xlsx`) by default, or `?format=csv` for the secondary roster CSV. Includes display name, gamertag, crew, role, status, and check-in time; the Contact details sheet is creator/Staff-only. Requires a successful audit entry before download. |
| `POST` | `/api/community/invites/[token]/accept` | Signed-in | Accept a one-time helper invitation. Limit 10/hour. |
| `POST` | `/api/content/image` | Signed-in; `covers` Partner+ | Shared image upload. `media` for events (5 MiB), `covers` for announcements/official art (5 MiB). It validates bucket, MIME, size, and the file's magic bytes, and applies a 30-per-hour per-user `imageUpload` limit. |
| `GET`, `POST` | `/api/cron/event-reminders` | Cron | Queue deduplicated deadline and event-start notifications for active registrations and crews. |
| `GET`, `POST` | `/api/cron/official-news` | Cron or Staff+ | Daily combined news + official-event sync. Cron calls respect `officialSync`; Staff calls bypass it. `maxDuration = 60`. |
| `GET`, `POST` | `/api/cron/sync-discord-roles` | Cron | Full guild member scan; maps owner/admin/else member. Not scheduled in `vercel.json`. |
| `GET`, `POST` | `/api/cron/sync-partner` | Cron or Partner+ | Legacy news-only alias. Not scheduled. |
| `POST` | `/api/discord/announcements` | `Bearer $DISCORD_EVENTS_SECRET` | Upsert a Discord announcement/message. |
| `POST` | `/api/discord/events` | `Bearer $DISCORD_EVENTS_SECRET` | Upsert a Discord event. |
| `POST` | `/api/discord/membership` | Signed-in | Verify the caller's Discord guild membership; own-row state only. Limit 10 per 10 minutes. |
| `POST` | `/api/discord/role-command` | `Bearer $DISCORD_COMMAND_SECRET` | Apply a website role change requested by `/webrole`; checks the requester's Discord roles. |
| `GET`, `POST` | `/api/events` | Public / Signed-in | List/filter events; submit a new community event (forced pending). Limit 10/hour. |
| `PATCH`, `DELETE` | `/api/events/[id]` | Author or Staff+ | Edit or delete an event. Content edits reset review. Staff deletes are audit-logged. |
| `POST` | `/api/events/[id]/pin` | Guardian direct; author/Staff request | Pin/unpin lifecycle: `pin`, `unpin`, `approve`, `reject`, `cancel_request`. |
| `GET` | `/api/events/[id]/crew-candidates` | Signed-in crew captain/manager | Search eligible members for a crew at this event. Limit 60 per 10 minutes. |
| `POST` | `/api/events/[id]/crews` | Signed-in | Create a crew registration; requires a saved gamertag. Limit 60 per 10 minutes. |
| `PATCH` | `/api/events/[id]/crews/[crewId]` | Crew captain or event manager | Rename a crew or change its registration status. |
| `POST` | `/api/events/[id]/crews/[crewId]/leave` | Crew member | Withdraw the caller from a crew. |
| `POST` | `/api/events/[id]/crews/[crewId]/members` | Crew captain or event manager | Add a member as `main` or `substitute`; event roster limits apply. |
| `PATCH`, `DELETE` | `/api/events/[id]/crews/[crewId]/members/[userId]` | Crew captain or event manager | Change a member's crew role or remove them. |
| `POST`, `DELETE` | `/api/events/[id]/registration` | Signed-in | Register, join the waitlist when full, or withdraw from an event that uses committed registration. Limit 30/hour. |
| `POST`, `DELETE` | `/api/events/[id]/rsvp` | Signed-in | Set or remove an RSVP (`going`, `maybe`, `cant_go`). Limit 30/hour. |
| `POST` | `/api/events/[id]/status` | Staff+ | Change an approved event's status to draft/published/cancelled/completed. |
| `GET`, `POST` | `/api/gallery` | Public / Signed-in | List approved items; submit a link or (Partner+) upload a file. Limit 10/hour. |
| `PATCH`, `DELETE` | `/api/gallery/[id]` | PATCH Staff+; DELETE uploader or Staff+ | Approve/reject; delete a row and its stored object. |
| `GET` | `/api/health` | Public | `200` healthy, `503` unconfigured, `502` database error. Body includes `database` and `rls`. |
| `GET`, `PATCH` | `/api/notifications` | Signed-in | Read your latest 50 notifications or mark your own rows read (`id` or `all`). |
| `GET`, `PATCH` | `/api/profile` | Signed-in | Read/update your own profile. The server takes the user id from the session. |
| `POST` | `/api/profile/timezone` | Any; no-op for anonymous | Save a supported time zone. Anonymous requests return `204` because the cookie/localStorage already holds it. |
| `GET`, `POST` | `/api/reports` | GET Partner+; POST Signed-in | List reports; submit a private report. Limit 8/hour. |
| `POST` | `/api/sync/official-sot` | Staff+ or Cron | Manual official-news sync. Staff calls bypass `officialSync`; cron calls respect it. |
| `POST` | `/api/webhooks/discord` | `x-discord-secret: $DISCORD_EVENTS_SECRET` | Combined Discord ingress for event/announcement payloads. |

### 13.1 Error conventions

| Status | Typical `error` values | Meaning |
|---|---|---|
| `400` | `invalid_json`, `invalid_input`, `confirmation_required` | Malformed or failed validation; check the request body. |
| `401` | `unauthorized` | A route explicitly checked for a user and found none. |
| `403` | `forbidden`, `invalid_origin`, `only_own_announcements_can_be_deleted` | Rejected by a role/ownership/origin guard; some guarded routes also use this for anonymous callers. |
| `404` | `not_found`, `event_not_found`, `target_not_found` | Row does not exist or is not visible under RLS. |
| `405` | `method_not_allowed` | Route exists but that method is not supported. |
| `429` | `rate_limited` | In-memory per-user limit reached. |
| `502` | upstream error string | Official source, Discord, or database operation failed. |
| `503` | `not_configured`, `admin_not_configured`, `maintenance_mode`, `official_sync_disabled` | Missing env, maintenance, or a disabled kill switch. |

Rate limits are in `src/lib/rate-limit.ts`. They are per Node process and reset on restart; they are not a distributed rate limiter. Representative limits: events 10 creates/hour, event edits 30/hour, RSVPs 30/hour, gallery submissions 10/hour, comments 30/hour, reports 8/hour, announcements 20/hour, moderation 30/hour.

---

## 14. Scripts and commands

### 14.1 npm scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the Next.js development server at `http://localhost:3000`. |
| `npm run build` | Production build. Set production-like env first; `NEXT_PUBLIC_*` values are baked in at build time. |
| `npm run start` | Serve the built app (run `npm run build` first). |
| `npm run lint` | ESLint with Next Core Web Vitals and TypeScript rules. |
| `npm run typecheck` | `tsc --noEmit` across the repository. |
| `npm test` | Node's built-in test runner over `tests/`. |
| `npm run supabase:start` | Start the local Supabase stack in Docker. |
| `npm run supabase:stop` | Stop the local stack without deleting its volume. |
| `npm run supabase:status` | Print local URLs and keys. |
| `npm run supabase:reset` | Drop, replay all migrations, and run the empty seed locally. Destructive. |
| `npm run supabase:test` | Run the pgTAP tests in `supabase/tests/` against the local database. |
| `npm run bot:webrole` | Start the `/webrole` Discord bot. |
| `npm run bot:announcements` | Start the Discord-to-website feed bot. |

### 14.2 Useful one-off commands

```bash
# Install exactly what the lockfile pins
npm ci

# Type-check without emitting files
npx tsc --noEmit

# Apply migrations to a linked hosted project
npx supabase db push

# Create a new migration file
npx supabase migration new add_something

# Run database tests directly
npx supabase test db

# Inspect the local stack
npx supabase status
```

### 14.3 Discord bot setup

Both bots load `.env.local` through `process.loadEnvFile` (Node 22+), so run them from the repository root.

1. Create a Discord application at the Discord Developer Portal.
2. Add a bot user and copy its token to `DISCORD_BOT_TOKEN`.
3. Put the application id in `DISCORD_CLIENT_ID` and the server id in `DISCORD_GUILD_ID`. The bot application and the OAuth app configured in Supabase may be different; the bot only needs to be in the server.
4. Invite the bot with the `bot` and `applications.commands` scopes. Grant only what each bot needs:
   - `/webrole` needs to read guild membership; it does not need to manage Discord roles, because it changes the **website** role.
   - `/sotafeed` needs View Channels and Read Message History for the channels it imports.
5. Set `DISCORD_COMMAND_SECRET` for `/webrole` and `DISCORD_EVENTS_SECRET` for `/sotafeed`.
6. Set `NEXT_PUBLIC_SITE_URL` to an address the bot can reach. `localhost` only works if the bot runs on the same machine.
7. Start one bot per process:

```bash
npm run bot:webrole
npm run bot:announcements
```

`/webrole` choices are deliberately only `owner`, `admin`, and `member`; there is no Partner choice. The target must have signed into the website at least once, otherwise the API returns `profile_not_found`.

`/sotafeed` has subcommands `add`, `remove`, `limit`, `list`, `enable`, and `disable`. It supports up to 8 channels, 1–25 recent messages per channel, syncs every 60 seconds, and stores its channel configuration in `site_settings.discord.channels`. It ignores bot-authored messages.

> The announcements bot uses `SUPABASE_SERVICE_ROLE_KEY` directly to read/write `site_settings`. Treat that process as a privileged backend service. Do not run it on an untrusted machine.

---
## 15. Design system, content, and assets

### 15.1 Visual direction

The design is intentionally editorial and nautical rather than a generic SaaS dashboard:

- **Deep-sea canvas** — a fixed dark gradient on `body`, with most wrappers transparent so the depth carries through the page.
- **Paper panels** — warm, slightly textured cards defined in `src/app/paper.css`, with torn/deckled edges and hand-drawn SVG ornaments.
- **Brass accent** — `#c8a45c`, used for rules, labels, focus states, and Discord embeds.
- **Display type** — Cinzel for headings and labels, evoking carved signage.
- **Body type** — Alegreya, an old-print serif that remains readable at small sizes.
- **One theme** — there is no light/dark toggle. The site is designed to be experienced in its dark nautical palette.

Both fonts are loaded with `next/font/google`, which downloads and self-hosts them at build time. There is no runtime request to Google Fonts. The CSS variables are `--font-cinzel` and `--font-alegreya`.

### 15.2 Layout and components

- `src/app/layout.tsx` is the root shell: metadata, fonts, `TimeZoneProvider`, skip link, header, maintenance banner, footer, back-to-top control, hover-glow controller, and live refresh.
- `src/components/layout/` holds the header, footer, page header, and brand lock-up.
- `src/components/ui/` holds small primitives (`Card`, `Container`, `Badge`, buttons). There is no third-party component library.
- `src/components/paper/` holds the SVG paper textures/ornaments used by the visual system.
- `src/components/home/` holds the composed landing page and its carousel.
- `src/components/event/`, `gallery/`, `official/`, and `discord/` hold feature-specific UI.
- `src/components/admin/` holds the Staff/Guardian dashboards and editors.

### 15.3 Accessibility intentions

The shell includes a skip-to-content link, landmark elements, labelled form controls, visible focus styles, keyboard-operable menus, and reduced-motion handling where motion is used. Gallery submissions require alt text. These are engineering intentions, not a claim of a completed WCAG audit.

If you add a new interactive component, test it with keyboard only and with `prefers-reduced-motion: reduce`. Do not rely on colour alone to communicate status.

### 15.4 Where public copy lives

`src/lib/content/site-config.ts` is the single source for most public-facing copy:

- `SITE` — name, short name, description, disclaimer, "Coming soon" text.
- `SOCIAL_LINKS` — Discord, YouTube, Twitch, X, Instagram, Facebook, TikTok, contact email.
- `NAV_LINKS` — base navigation entries.
- `HERO`, `ABOUT`, `CINEMATIC`, `FEATURES`, `PREVIEWS` — homepage/about copy.
- `EVENT_TYPES`, `EVENT_STATUSES`, `EVENT_REGIONS`, `EVENT_PLATFORMS`, `ASIAN_TIMEZONES` — form and display options.
- `PLACEHOLDER` and `EMPTY_FOR_BETA` — sentinel values. The UI must render placeholders as "Coming soon" or omit them, never as a broken external link.

Current placeholders include YouTube, Twitch, X, TikTok, and the contact email. Discord, Instagram, and Facebook have real URLs. If you launch publicly, replace the placeholders in this file or intentionally remove those links.

### 15.5 Important assets

| Asset | Use |
|---|---|
| `public/media/sot-moonlit-shore.png` | Current homepage hero background |
| `public/media/sot-galleon.jpg` | About/legacy feature imagery |
| `public/media/sot-horizon.jpg` | Fallback horizon image |
| `public/news/official-news.jpg` | Fallback image for official news |
| `public/brand/logo-asia.png` | Brand lock-up / social image source |
| `public/media/sot1-hero.mp4`, `sot-tavern-motion.mp4`, `sot-horizon-motion.mp4`, `sot-galleon-motion.mp4` | Legacy motion clips; present but not mounted in the current homepage |
| `public/backgrounds/SOURCE.md` | Notes on background sources |
| `docs/assets.md` | Asset inventory and intended usage; partially historical |

### 15.6 Asset rights and accuracy

Several images are community/fan material supplied for this project. Before a public launch, confirm that every image, logo, font, and video is either original, properly licensed, or used with permission. `docs/assets.md` is a useful starting point but it is **not** a complete rights register and it incorrectly describes the current hero as a video loop; the current hero is the static moonlit image above.

Sea of Thieves artwork and trademarks remain the property of Microsoft/Rare. This project's use is unofficial and non-commercial in intent; that does not automatically grant permission to redistribute every asset. If you fork the repository, replace any asset you cannot justify.

### 15.7 Adding a page or feature

A practical checklist:

1. Decide whether the data is public, member-owned, or staff-only.
2. Add a migration for any schema/policy change; never edit applied migrations.
3. Add a Server Component for first render, and a route handler for mutations.
4. Validate every input with Zod; never trust a user id, role, or status from the client.
5. Add the route to the navigation only if the feature flag should control it.
6. Add empty, loading, error, and unauthenticated states.
7. Add a test for pure parsing/normalisation logic and a database test for a new policy.
8. Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`.

---

## 16. Testing and quality checks

### 16.1 Test suites

| Suite | Location | Runner | What it covers |
|---|---|---|---|
| Official schedule | `tests/official-schedule.test.ts` | `node --test` | Recurrence expansion, UTC boundaries, live/next selection, 2-hour assumption, Fight Nights 24-hour rule |
| Gallery media | `tests/gallery-media.test.ts` | `node --test` | Provider URL parsing, direct media extensions, private-host rejection, embed URL derivation |
| Official hub data | `tests/official-hub-data.test.ts` | `node --test` | Parsing official Event Hub records and preserving source/provenance fields |
| Next boundary | `tests/next-boundary.test.ts` | `node --test` | Guards around server/client module boundaries and forbidden imports |
| Community permissions | `tests/community-permissions.test.ts` | `node --test` | Grant rules, invitation token shape, URL safety, and request validation |
| Profile identity and registration errors | `tests/profile-validation.test.ts`, `tests/registration-errors.test.ts` | `node --test` | Gamertag/display-name normalization, stream-link validation, normalized-payload round-trip, and user-safe registration error mapping |
| Crew and event rules | `tests/crew-errors.test.ts`, `tests/crew-helpers.test.ts`, `tests/event-deadline.test.ts`, `tests/event-formats.test.ts` | `node --test` | Crew size/role rules, crew error mapping, registration deadlines, and event-format labels |
| Discord membership | `tests/discord-membership.test.ts` | `node --test` | Sign-in gate, membership cache, and protected-action rules |
| Authentication redirects | `tests/auth-next-path.test.ts` | `node --test` | Same-origin `next` handling, protocol-relative/backslash/control-character rejection, and no redirect back to sign-in or the OAuth callback |
| Account access gate | `tests/auth-membership-gate.test.ts` | `node --test` | Account deletion and privacy settings stay reachable before Discord membership; community pages and mutations remain gated |
| Roster export | `tests/roster-export.test.ts` | `node --test` | CSV escaping, formula-injection protection, valid stored-ZIP OOXML workbook, sheet contents, and contact-sheet exclusion for helpers |
| Event cover media and upload signatures | `tests/event-cover-media.test.ts`, `tests/image-signature.test.ts` | `node --test` | Direct image/GIF/video URL policy, provider rejection, local-dev origin, and JPEG/PNG/WebP/GIF magic bytes |
| Gallery review and session detection | `tests/gallery-review.test.ts`, `tests/auth-session-cookie.test.ts` | `node --test` | Inline provider previews, direct-video play confirmation, missing-preview blocking, and Supabase auth-cookie detection |
| RLS/security SQL | `supabase/tests/rls_test.sql`, `security_test.sql` | `supabase test db` (pgTAP) | Policy coverage, role helpers, cross-user access attempts, privileged functions |
| Event helpers and registration delegation | `supabase/tests/event_helpers_test.sql`, `event_helper_registration_test.sql` | `supabase test db` (pgTAP) | One-time invites, grant limits, revocation, scoped roster/check-in, deadline bypass, and audit rollback |
| Event regions | `supabase/tests/event_regions_test.sql` | `supabase test db` (pgTAP) | Seven canonical region names, legacy-value cleanup, and the database check constraint |
| Waitlist, notifications, reminders, and roster export | `supabase/tests/registration_waitlist_test.sql`, `event_review_notifications_test.sql`, `export_and_search_test.sql` | `supabase test db` (pgTAP) | FIFO solo and whole-crew promotion, gamertag gate, event-review recipients and links, notification ownership/read guard, reminder deduplication, organizer/helper export permissions, contact privacy, and durable export audit |
| Profile identity and Discord membership | `supabase/tests/profile_identity_test.sql`, `discord_membership_test.sql` | `supabase test db` (pgTAP) | Gamertag normalization, profile save, immutable Discord identity, and membership cache access |
| Crew registration and public roster | `supabase/tests/event_crew_registration_test.sql`, `event_public_roster_test.sql`, `event_registration_*.sql` | `supabase test db` (pgTAP) | Crew capacity/roles, public-roster field filtering, registration modes, deadlines, and self-audit rollback |
| Account deletion guard | `supabase/tests/account_deletion_test.sql` | `supabase test db` (pgTAP) | The sole Guardian is blocked, the profile survives, the cascade trigger refuses the last owner role delete, a second Guardian unlocks deletion, non-owners pass, and the old profile-deleting RPC is gone |
| Gallery approval notifications | `supabase/tests/gallery_approval_notification_test.sql` | `supabase test db` (pgTAP) | Approval notifies the uploader once with a working gallery link, and rejection does not notify |

Run the JavaScript/TypeScript suite:

```bash
npm test
```

At the **2026-11-30 local snapshot**, `npm test` reports **110 passing tests across 20 files** and `npx supabase db test` reports **340 passing tests across 20 SQL files**. The counts are a snapshot, not a contract; the test files are the source of truth.

Run the database suite (local stack must be running):

```bash
npm run supabase:test
```

### 16.2 Other quality gates

| Command | Checks |
|---|---|
| `npm run typecheck` | Strict TypeScript across `src`, tests, and config |
| `npm run lint` | Next.js Core Web Vitals and TypeScript rules |
| `npm run build` | Production compilation, route generation, and server/client boundary validation |
| `npm run smoke -- https://your-domain` | Public pages, health, sitemap, and robots against a deployed URL; does not replace manual auth/cron/upload checks |
| `/api/health` | Runtime Supabase connectivity and RLS expectation |

### 16.3 What CI actually runs

`.github/workflows/ci.yml` runs `npm ci`, a local Supabase start/reset, the pgTAP suite, `npm test`, lint, typecheck, and a production build. It has no hosting credentials and does not deploy. Production deployment is a separate approved operation.

### 16.4 Test-writing notes

- Pure logic belongs in `src/lib/**` with no React/Next imports so it can be tested with the Node runner.
- Do not import `server-only` modules from a test that runs in a client-like context; the `next-boundary` test exists to catch accidental client imports.
- Database tests should prove both the allow and deny cases, not only the happy path.
- When changing official schedule rules, add a fixture with a real-world time-zone edge (for example a US DST transition or an Asia zone with no DST).

---

## 17. Deployment

### 17.1 Topology

```text
GitHub main branch or pull request
   │  push or PR triggers .github/workflows/ci.yml
   ▼
GitHub Actions (Node 22)
   ├─ npm ci
   ├─ local Supabase start/reset
   ├─ pgTAP database tests
   ├─ Node tests
   ├─ npm run lint
   ├─ npx tsc --noEmit
   └─ npm run build
        │
        ▼
Verified build
        │
        ▼
Production host (configured separately)
   ├─ daily cron 03:00 UTC → /api/cron/official-news
   ├─ daily cron 09:00 UTC → /api/cron/event-reminders
   ├─ Supabase Auth + Postgres + Storage
   └─ optional Discord webhooks / bots
```

### 17.2 Prepare Supabase

1. Create a Supabase project in the region closest to the community (Singapore is a sensible default for Southeast Asia; choose based on your users and latency tests).
2. Link the project locally and push migrations:

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push
```

3. Confirm that all 85 migrations applied and the storage buckets exist (`avatars`, `gallery`, `covers`, `media`).
4. Configure Auth → URL Configuration: Site URL = production origin; redirect URLs include the production `/auth/callback` and local development callback.
5. Enable the Discord provider and paste the client id/secret. The Discord Developer Portal redirect URI must be the Supabase callback, not the site callback.
6. Copy the project URL, anon key, and service-role key into Vercel environment variables.

### 17.3 Prepare Vercel

1. Import the GitHub repository into Vercel as a Next.js project.
2. Set the production branch to `main`.
3. Add environment variables for Production (and Preview if you use previews):

| Variable | Production value |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://your-domain` |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key (secret) |
| `CRON_SECRET` | Long random string (secret) |
| `DISCORD_EVENTS_SECRET` | Optional, for Discord ingress |
| `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`, role ids | Optional, for role sync/bots |
| `DISCORD_COMMAND_SECRET` | Optional, for `/webrole` |
| `OWNER_LOGIN_*` | Optional, only during bootstrap/recovery |

4. `NEXT_PUBLIC_*` values are baked into the client bundle at build time. Changing one requires a new deployment, not just a runtime restart.
5. Do not add the service-role key to any `NEXT_PUBLIC_*` variable.

### 17.4 Deployment credentials

CI requires no repository secrets. Do not add hosting credentials to the CI workflow.

If you later add a manual deployment workflow, keep its credentials in repository or environment secrets and require a manual approval. The original Vercel project’s secrets must never be reused for a client deployment.

### 17.5 Deploy

CI runs on every push and pull request, but it does not deploy.

Deploy only after the hosted database has every migration through `0087`, the target environment variables are set, and the smoke test has passed. Use the chosen host’s documented deploy command or a manually approved deployment workflow.

For a Vercel deployment, run `npx vercel --prod` yourself after approval. Do not connect automatic Git deployments until the database is ready.

### 17.6 Cron

`vercel.json` registers two daily crons:

```json
{ "path": "/api/cron/official-news", "schedule": "0 3 * * *" }
{ "path": "/api/cron/event-reminders", "schedule": "0 9 * * *" }
```

- The schedule is UTC, so 03:00 UTC is 11:00 in Singapore, 12:00 in Tokyo, and 08:30 in Kolkata. The reminder job runs six hours later.
- Vercel Hobby accounts only allow daily cron granularity; do not change these to hourly schedules on Hobby.
- Vercel sends `Authorization: Bearer $CRON_SECRET` if the variable exists. Without it, both cron requests are rejected as forbidden.
- The official job fetches news and events sequentially and can take up to 60 seconds. The reminder job is short and idempotent.
- Trigger manual tests after the first deploy:

```bash
curl -i -H "Authorization: Bearer $CRON_SECRET" https://your-domain/api/cron/official-news
curl -i -H "Authorization: Bearer $CRON_SECRET" https://your-domain/api/cron/event-reminders
```

### 17.7 First production Guardian

1. Sign in with Discord once.
2. In Supabase SQL, grant the `owner` role to that auth user id (see [Create your first Guardian](#76-create-your-first-guardian)).
3. Open `/admin/control`, configure the Discord webhook/feed if desired, and verify the kill switches.
4. Disable `OWNER_LOGIN_ENABLED` after Discord access works.

### 17.8 Domain and URL changes

When the domain changes, update all of these together:

1. `NEXT_PUBLIC_SITE_URL` in Vercel (and any local env).
2. Supabase Auth Site URL and redirect URLs.
3. Discord Developer Portal redirect URI (if the Supabase project changed).
4. Any bot's `NEXT_PUBLIC_SITE_URL`.
5. Redeploy so client-side metadata and links are rebuilt.

### 17.9 Rollback

- Hosting: promote a previous deployment or roll back at the hosting provider.
- Database: restore from a Supabase backup. Migrations are forward-only; there is no down-migration convention in this repository.
- If a deployment is bad but the database is healthy, rolling back the app is usually enough.

### 17.10 Release checklist

- [ ] `npm run typecheck` passes.
- [ ] `npm run lint` passes.
- [ ] `npm test` passes.
- [ ] `npm run build` passes with production-like env.
- [ ] New migrations are applied to the target database.
- [ ] `/api/health` returns `200`.
- [ ] `/login` completes a real Discord OAuth round trip.
- [ ] A normal Pirate can submit an event and see it only after approval.
- [ ] A Guardian can open `/admin/control`.
- [ ] The official cron returns `200` and `sync_state` advances.
- [ ] Discord webhook posts (if enabled).
- [ ] No secret appears in the client bundle, logs, or screenshots.

### 17.11 Hosting elsewhere

The application is not tied to Vercel. The host must provide a Node.js 22 runtime, run `npm ci && npm run build`, start the Next.js standalone server, inject the variables in `.env.example`, and provide scheduled HTTP calls for the two cron routes.

- **Hostinger Business / Web Apps:** see [`docs/DEPLOY_HOSTINGER.md`](docs/DEPLOY_HOSTINGER.md). Do not use the basic PHP plan or an unmanaged VPS.
- **Netlify:** the closest managed Next.js alternative; verify the same login, upload, cron, and image checks.
- **VPS:** only with a managed-server agreement; it is not a handover-friendly default for a non-technical client.

The launch checklist is [`docs/GO_LIVE_CHECKLIST.md`](docs/GO_LIVE_CHECKLIST.md).

---
## 18. Operations runbook

### 18.1 Daily and weekly checks

| When | Check | Action if wrong |
|---|---|---|
| Daily | `/api/health` returns `200` | Inspect Vercel logs and Supabase status; verify env keys |
| Daily | Last cron response in Vercel logs is `200` or a reported partial success | Re-run manually; check the upstream official site |
| Daily | `sync_state` timestamps are advancing | Check `officialSync`, `CRON_SECRET`, and the event/news result body |
| Daily | Report/moderation queues | Resolve or assign in `/admin/reports` |
| Weekly | Event review queue | Approve, reject, or ask the host for missing details |
| Weekly | Audit log | Look for unexpected role changes or deletions |
| Weekly | Supabase database/storage usage | Clean up rejected media if needed; review plan limits |
| Monthly | Rotate high-value secrets if staff changed | Update Vercel/Supabase/bot env and redeploy |
| Before major change | Manual Supabase backup | Take a snapshot or export |

### 18.2 Feature flags and kill switches

These live in `site_settings` / `site_layout_config` and are edited by a Guardian in `/admin/control`.

| Switch | Default | Current effect |
|---|---|---|
| `features.events` | `true` | Hides the `/events` nav link when false. It does **not** disable the route. |
| `features.gallery` | `true` | Hides the `/gallery` nav link when false. |
| `features.news` | `true` | Hides the `/announcements` nav link when false. |
| `features.discordEvents` | `true` | Stored but not currently wired to navigation or page rendering. |
| `maintenanceMode` | `false` | Shows the maintenance banner and blocks new event creation and gallery uploads. |
| `galleryUploads` | `true` | Blocks gallery link/file submissions when false. |
| `officialSync` | `true` | Blocks scheduled official syncs when false; a Staff/Guardian manual run bypasses it. |
| `discordAutoPost` | `true` | Blocks all outbound Discord webhook posts when false. |
| `crewSubmissions` | `true` in the DB default | Legacy key; it is not in the TypeScript kill-switch type and the current app never reads it. |

Important: feature flags are currently a navigation convenience, not an authorization boundary. A direct URL still renders unless the route itself checks a flag. If you need to disable a feature completely, add a server-side guard rather than relying on the hidden nav link.

### 18.3 Official sync runbook

**If the cron reports `403`:** `CRON_SECRET` is missing or does not match the header Vercel sends. Set the same value in Vercel and redeploy.

**If the cron reports `503 official_sync_disabled`:** a Guardian turned off `officialSync`. Turn it back on, or run the manual Staff action.

**If the upstream is slow or blocked:** the sync tries RSS, then HTML, then `r.jina.ai`. A failure leaves previous rows intact. Retry later; do not delete `official_updates` to "reset" it.

**If only one half fails:** the route returns `200` when either news or events succeeds. Inspect the `news` and `events` objects in the response. `sync_state` has separate source records.

**If the countdown is wrong:** check `official_events.recurrence`, `official_event_exceptions`, and the current UTC time. The schedule logic is pure and covered by tests; prefer fixing the parser/rule over editing rows by hand.

### 18.4 Role and staff changes

- Use `/admin/users` for normal role changes. Do not edit `user_roles` by hand unless bootstrapping or recovering.
- The last Guardian cannot be demoted by `admin_set_role`; if you need to transfer ownership, grant Guardian to the new person first, verify access, then demote the old one.
- Removing a role takes effect on the next request because routes re-check the database. A cached page may still show an old control until refresh.
- Role changes are audit-logged. Review `/admin/settings` after any staff transition.

### 18.5 Content moderation

1. Triage the report queue; never reply publicly with reporter identity.
2. Hide/remove comments through the moderation API; do not delete the report before recording an action.
3. For gallery items, reject rather than delete if you may need the audit trail; delete only for illegal/harmful content or storage cleanup.
4. For events, reject with a clear internal note; the submitter can edit and resubmit, which returns the event to the queue.
5. For urgent safety issues, use Guardian master control to remove the content it supports (not another author's announcement), then preserve the audit log.

### 18.6 Account deletion requests

Users can self-delete in `/settings`. If someone cannot sign in, verify ownership through Discord and use the Supabase dashboard to delete the auth user plus profile rows. Remember that audit/report records may need to be retained for safety; follow the privacy policy and applicable law.

### 18.7 Backups and restoration

- Enable Supabase backups and confirm the retention window for your plan.
- Before a risky migration, take a manual backup/snapshot.
- Test restoration on a separate project, not against production.
- Storage objects are not included in a database dump. The public buckets can be rebuilt from source where possible; private gallery objects need a separate backup strategy if they matter.

### 18.8 Secret rotation

Rotate immediately if a secret is exposed. Order of operations:

1. Create the new secret.
2. Update Vercel/Supabase/bot environment.
3. Redeploy or restart the affected process.
4. Verify the integration.
5. Revoke the old secret.

Rotatable secrets: `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `DISCORD_EVENTS_SECRET`, `DISCORD_COMMAND_SECRET`, `DISCORD_BOT_TOKEN`, `OWNER_ACCESS_PASSWORD`, `OWNER_LOGIN_PASSWORD`. Changing `SUPABASE_SERVICE_ROLE_KEY` requires updating Vercel and any bot process that uses it.

---

## 19. Security and privacy model

### 19.1 Trust boundaries

| Boundary | Trusted? | Notes |
|---|---|---|
| Browser input | No | Validated with Zod, sanitised, length-limited; user ids/roles come from the session, never the body. |
| Supabase anon client | Limited | RLS is the enforcement layer; the anon key is public by design. |
| Supabase service role | Fully trusted | Server-only; bypasses RLS; never shipped to the browser. |
| Discord bot process | Fully trusted | Holds a bot token and, for the announcements bot, the Supabase service key. |
| Official upstream content | Untrusted data | Parsed/validated; displayed with React escaping; no raw HTML rendering. |
| Member media links | Untrusted | Validated to known providers/direct media; no server-side fetch of arbitrary links. |

### 19.2 Controls in place

- **Authentication** through Supabase Auth and Discord OAuth; cookie sessions refreshed by the proxy.
- **Authorization** through server-side role helpers plus RLS. The UI is not the security boundary.
- **Input validation** with Zod and sanitisers on every write route.
- **CSRF/origin guard** on `POST`, `PATCH`, `PUT`, and `DELETE`. A request with an `Origin` header that does not match the site (or configured production/local origins) is rejected with `403 invalid_origin`.
- **CSP and headers**: `default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, restricted frame sources, `X-Frame-Options: DENY`, `nosniff`, strict referrer policy, restrictive permissions policy, and HSTS in production.
- **Upload checks**: bucket allowlist, role check, MIME allowlist, size cap, and a magic-byte check on the shared `covers`/`media` uploader. Gallery uploads also verify image/video signatures. Storage policies provide a second layer.
- **Private gallery reads** through short-lived signed URLs rather than public object URLs.
- **`covers`/`media` uploads** now verify that the first bytes match the declared JPEG, PNG, WebP, or GIF type, and are capped at 30 uploads per user per hour. This rejects accidental type confusion, not a determined attacker; treat public assets as public, not as a malware scanner.
- **Rate limiting** on writes and the temporary Guardian entrance.
- **Audit logging** for role changes and sensitive Staff/Guardian actions.
- **No analytics/trackers** and no third-party runtime font requests.

### 19.3 Known security limitations

- The CSP allows `'unsafe-inline'` for scripts because of Next.js's inline bootstrap; it is not a nonce-based CSP. React escaping and the Markdown renderer (no raw HTML) are the primary XSS defences.
- Rate limiting is in-memory per process. It is not shared across serverless instances and resets on cold start/deploy. It reduces casual abuse, not a determined distributed attacker.
- There is no MFA requirement for Staff/Guardian accounts. Discord account security is the effective second factor only if the Discord account itself uses MFA.
- There is no separate site-level email-verification step in the Discord OAuth flow; identity trust is delegated to Discord and Supabase.
- The temporary Guardian password entrance is a high-value recovery path. Keep it disabled and remove its secrets when not in use.
- Account deletion does not sweep every private Storage object.
- The service-role key and bot tokens are high-impact secrets. A compromised announcements bot is equivalent to a compromised backend.
- There is no formal penetration test or bug-bounty programme recorded in the repository.

### 19.4 Privacy

Data the site stores: Discord id/username/avatar, display name, optional profile fields, email if Supabase receives it from Discord, time zone, RSVPs, comments, reports, submissions, and audit/moderation records.

The site does not run advertising or analytics scripts. Official sync and Discord webhook calls send only the data needed for those integrations; member media links are not fetched by the server.

The public privacy page is the user-facing statement. If you change data collection, retention, or third parties, update `/privacy`, `/terms`, and `/data-request` together.

### 19.5 Reporting a vulnerability

The repository's `SITE.socialLinks` contact entry is still a placeholder. Before launch, replace it with a monitored security contact and publish it on `/security`. Do not disclose a vulnerability publicly before the maintainers have had a reasonable chance to fix it.

---

## 20. Troubleshooting

### 20.1 Setup and environment

| Symptom | Likely cause | Fix |
|---|---|---|
| `/api/health` returns `503` with `unconfigured` | Missing `NEXT_PUBLIC_SUPABASE_URL` or anon key | Fill `.env.local`, restart `npm run dev` |
| `503` with `admin_not_configured` | Missing `SUPABASE_SERVICE_ROLE_KEY` | Add the service-role key server-side; never expose it as `NEXT_PUBLIC_*` |
| Build fails on `metadataBase` / `Invalid URL` | `NEXT_PUBLIC_SITE_URL` is malformed (for example missing the scheme) | Set a full origin such as `https://example.com` |
| `supabase start` fails | Docker is not running, or ports 54321–54324 are occupied | Start Docker; stop conflicting services; retry |
| `npm ci` fails on Node version | Node is too old for Next 16 | Use Node 22 LTS |
| Local pages render but writes fail | Supabase not configured, or migrations not applied | Check env, then `npm run supabase:reset` |

### 20.2 Authentication and roles

| Symptom | Likely cause | Fix |
|---|---|---|
| Discord says `redirect_uri_mismatch` | Discord Developer Portal callback is not the Supabase callback | Set it to `https://<project-ref>.supabase.co/auth/v1/callback` |
| OAuth returns to the site but no session | Supabase redirect allowlist/site URL is wrong, or cookies are blocked | Add the exact `/auth/callback` URL; test in a normal browser window |
| Signed in but `/admin` is forbidden | Your account has only `member` | Grant `admin`/`owner` in `user_roles`; sign out/in |
| Guardian form does not appear on `/login` | `OWNER_LOGIN_ENABLED` is not exactly `true` | Set it to `true` and redeploy; confirm the other owner env vars |
| Guardian passphrase rejected | Wrong passphrase, rate limit, or real account password wrong | Wait 15 minutes; verify the three owner env vars; check server logs |
| Role removed but old tab still shows controls | The page was cached; authorization is re-checked on request | Refresh; the next API call should be forbidden |

### 20.3 Events

| Symptom | Likely cause | Fix |
|---|---|---|
| Submitted event is not public | It is `pending`/`draft` by design | Staff must approve it in `/admin/events` |
| Event disappeared after editing | Content edits reset `review_status` to pending | Approve it again; do not bypass the trigger |
| Selecting Fight Nights/Last Ship Standing returns `invalid_input` | Picker and Zod enum are out of sync | See [Event format mismatch](#event-format-mismatch-known-bug); align the lists |
| Pin fails with "must be published and approved" | Event is draft/pending, or another event is already featured | Publish/approve first; unpin the existing event |
| Staff cannot approve | Account lacks `admin`/`owner`, or the event is not pending | Check role; refresh the queue |
| Times look shifted | Viewer zone is not the host zone | Use the time-zone picker; UTC is the default and is intentional |

### 20.4 Gallery and uploads

| Symptom | Likely cause | Fix |
|---|---|---|
| `403` when uploading a file | You are not Partner+ | Use a media link as a Pirate, or ask for Partner |
| `invalid_input` for a link | Unsupported provider, non-media URL, credentials, or private host | Use YouTube/Vimeo/Streamable or a direct image/video URL |
| Upload rejected | Wrong MIME, too large, or failed signature check | Use JPEG/PNG/WebP up to 10 MiB or MP4/WebM up to 50 MiB |
| Image stops loading after a week | Private gallery signed URL expired | Reload the page to mint a new URL; do not hotlink the signed URL |
| Image broken in production | Public bucket URL/CSP/Next image host | Check the URL, the bucket, and `next.config.ts` remote patterns |
| Gallery item missing | Status is pending or rejected | Staff or a Guardian must approve it |

### 20.5 Official sync and cron

| Symptom | Likely cause | Fix |
|---|---|---|
| Cron `401`/`403` | `CRON_SECRET` missing or mismatched | Set it in Vercel; redeploy; use the exact Bearer header |
| Cron `503 official_sync_disabled` | `officialSync` kill switch is off | Re-enable in `/admin/control` |
| Cron `502` | Both upstream syncs failed, or Supabase service role missing | Check `SUPABASE_SERVICE_ROLE_KEY`, upstream status, Vercel logs |
| News stopped updating | Upstream HTML/RSS changed, or `r.jina.ai` rate-limited | Check logs; retry later; update the parser with a test fixture |
| Countdown wrong | Recurrence/exceptions data or UTC clock | Inspect `official_events` and `official_event_exceptions`; run schedule tests |
| Old images disappeared | A parse returned no image and overwrote it | The sync is supposed to preserve old images; check for a regression |

### 20.6 Discord

| Symptom | Likely cause | Fix |
|---|---|---|
| No outbound posts | Webhook URL empty, `discordAutoPost` off, or Discord outage | Configure the URL in `/admin/control`; enable the switch; check logs |
| Webhook posts duplicate | Both the GitHub Action and Vercel Git integration deployed, or a retry | Keep one deployment path; check event/announcement transitions |
| Bot exits at startup | Missing token/client/guild/secret env | Read the thrown error; set the variables in `.env.local` |
| `/webrole` says profile not found | Target never signed into the website | Ask them to sign in once |
| `/webrole` forbidden | Requester lacks the Discord owner/admin role | Check `DISCORD_OWNER_ROLE_ID` / `DISCORD_ADMIN_ROLE_ID` and the caller's roles |
| Role sync demoted a Partner | This happened before the sync learned to skip existing Partners; a build older than that fix is still deployed | Confirm the deployed version includes the Partner check in `/api/cron/sync-discord-roles`, then grant Partner again |
| Discord feed empty | Feed disabled, no channels configured, or bot cannot read history | Use `/sotafeed list`; enable; check channel permissions |
| Member is in Discord but site says not joined | `DISCORD_GUILD_ID` points at another server, the bot is not in that server, or the profile has a stale Discord id | Run `npm run discord:check`; compare the guild to the invite; sign out and back in to refresh the OAuth identity |

### 20.7 General debugging

```bash
# Is the app healthy?
curl -sS https://your-domain/api/health

# What is the local Supabase state?
npx supabase status

# Are there type errors?
npm run typecheck

# Did a page/route break the client boundary?
npm run build
```

Check Vercel Runtime Logs for server errors and Supabase Logs for database/auth/storage errors. Do not paste full request headers or env values into tickets; redact cookies, tokens, and keys.

---
## 21. Known gaps and dormant code

This section is deliberately blunt. A new maintainer should know which parts are live, which are legacy, and which are known defects rather than discover them by accident.

### 21.1 Retired or dormant product areas

| Area | Current reality |
|---|---|
| Guides | `guides` table, queries, validation, and some components remain, but there is no public guide route and no navigation entry. Treat it as dormant. |
| Crew finder | The `crew_listings` and `crew_applications` tables remain, and `src/lib/crew/validation.ts` is still imported by live code for its sanitisers. The crew queries and types were deleted. There is no public crew route. Treat the tables as dormant. |
| Event hosts | `event_hosts` exists in the schema but current event forms and pages do not manage co-hosts. |
| Profile stream-link visibility | `profile_private.stream_links_public` remains in the schema and API read path, but the read-only row was removed from `/profile` and no UI or RPC argument changes it. Treat it as dormant. |
| Consents | `user_consents` exists but active profile/settings flows do not write it. |
| Moderation actions | The table is active through the report RPC, but there is no separate standalone moderation-history page beyond reports/audit. |
| Home section order | `site_layout_config.home_sections.order/hidden` and `site_settings.home.sectionOrder` are stored and editable, but the composed homepage does not consume either. Navigation order **is** consumed. |
| Cinematic sections / GSAP / Three.js | Removed. `components/sections`, `components/scroll`, `components/three`, `components/visuals` and `lib/scroll` are gone. The `three`, `gsap` and `@react-three/fiber` packages are still in `package.json` but nothing imports them. Several motion clips remain unused in `public/media`. |
| `discordEvents` feature flag | Stored in settings and visible in the control panel, but not wired to nav/page logic in the current build. |

### 21.2 Known defects and rough edges

| Gap | Impact | Sensible next step |
|---|---|---|
| **Several less-used client mutations still use raw `fetch`.** The main profile, event, RSVP, status, comment, report, delete, upload, and control/master flows now use `fetchJson`, but `CrewRegistrationPanel`, `CrewMemberPicker`, `EventPinControl`, `EventPinQueue`, `AnnouncementForm`, gallery/moderation forms, role management, and notifications still have hand-written `fetch` calls. | A dropped connection or HTML error page can still leave one of those buttons pending or show an unhelpful failure. They are lower-traffic paths, not the main profile/event flows. | Adopt `fetchJson` in the remaining components and keep pending state in `finally`. |
| **A timed-out create can still be retried into a duplicate.** `EventForm` and the comment form now time out and show a retryable error, but if the server commits and the response is lost, a user retry creates a second row. | Duplicate event/comment rows are possible in that narrow window. Profile writes are idempotent, so they are unaffected. | Add an idempotency key or a post-timeout "check your content before retrying" recovery step. |
| **External cover files are hotlinked.** A pasted image/GIF/video URL is stored as-is, not copied into the `media` bucket. | If the remote host removes the file, expires the signed URL, blocks hotlinking, or changes the path, the cover breaks. Video playback also depends on the host serving a browser-compatible codec and range requests. | Offer an optional "copy to this site" path for small images; document that external links are the host's responsibility. |
| **Provider embeds are deliberately unsupported.** YouTube, Vimeo, Streamable, and similar page URLs fail cover validation. | Hosts cannot paste a normal YouTube/Vimeo watch page as a cover; they must use a direct media file URL. This is the approved scope, not an accidental omission. | Keep direct-media validation. If embeds are ever approved, add a separately reviewed iframe/provider allowlist. |
| **No per-account storage quota.** The upload route now rate-limits to 30 uploads/hour and verifies magic bytes, but a patient account can still fill the public buckets over time. | Storage cost growth and abuse are slowed, not capped. | Add a per-account object/byte quota or periodic orphan sweep. |
| `/api/cron/sync-discord-roles` is not in `vercel.json` | Staff/Guardian roles do not auto-sync unless an external scheduler calls it | Add a schedule when you want Discord to be the source of truth for Staff and Guardian |
| `BOOTSTRAP_ADMIN_DISCORD_IDS` is documented in `.env.example` but never read | Setting it does nothing | Remove it or implement a one-time bootstrap flow |
| `.env.example` contains a stale comment saying Discord is unused | Misleads new developers; Discord OAuth is active | Update/remove the comment |
| Control-panel labels are stale | "Maintenance mode" says it hides public sections (it shows a banner and blocks new event/gallery writes); "official auto-sync" says hourly (the cron is daily) | Update the labels in `src/components/admin/MasterControl.tsx` |
| Official-update editor is Guardian-only in the UI | The API accepts Staff+, but the only screen is `/admin/control`, which Staff cannot open | Move the editor to a Staff page or expose it in `/admin/settings` |
| No public member directory or `/u/[id]` profile route | The legacy profile visibility flag is retained but not read by current surfaces; only the gamertag and avatar-roster opt-in appear on event rosters | Add a safe public profile route if a directory is ever desired |
| `avatars` bucket has no upload UI | Profile avatars come from Discord and are not editable | Add an avatar uploader or remove the bucket from active docs |
| Account deletion does not sweep every private Storage object | Orphaned gallery objects can remain | Add a storage cleanup job/edge function or document retention |
| Legacy root-level `media` objects | The path-scoped Storage policies only recognise `<user-id>/...`; older root-level objects remain public but their uploader can no longer delete or replace them | Clean them up with the service role, or migrate them under each owner’s folder |
| Rate limiting is in-memory per process | Limits are inconsistent across serverless instances | Move to a shared store (Redis/Upstash) if abuse becomes material |
| Partner pin request/cancel audit depends on the `events_audit_change` trigger | The pin API deliberately skips those two audit writes; renaming or removing the trigger silently stops both rows | Keep the trigger name and transition coverage when changing event audit |
| No MFA requirement for Staff/Guardian | Discord account compromise can become site compromise | Require MFA on Discord for privileged staff |
| CSP uses `'unsafe-inline'` for scripts | Weaker XSS mitigation than a nonce-based CSP | Adopt a nonce/hash-based CSP when Next.js integration allows |
| No staging environment | Changes are tested against local or production | Add a staging app + separate Supabase project if the project grows |
| Public copy still contains placeholder social/contact values | Broken or hidden links if launched as-is | Replace them in `src/lib/content/site-config.ts` before launch |
| Asset rights are not fully documented | Public redistribution risk | Audit `public/` and complete a rights register |

### 21.3 Documentation truth

- `README.md` is the reference for architecture, schema, API, and operations. If it disagrees with the code, verify the code and update the README in the same change.
- `docs/qa-report.md` and parts of `docs/assets.md` are older and may disagree. Trust the code first, then this README.
- `docs/brand.md` and `docs/content.md` remain useful for voice and visual intent, but they are not an API/schema reference.
- `docs/local-supabase.md` and `docs/OWNER_SETUP.md` are supplementary setup notes; the commands in this README are the current baseline.
- `docs/security-audit.md` is a point-in-time audit, not a guarantee that later changes were reviewed.
- `docs/REGISTRATION_DEPLOYMENT.md` records the 2026-11-28 local verification and the 2026-11-30 hosted rollout. It is not a substitute for a full account-level smoke test.
- `docs/assets.md` incorrectly describes video loops as the current background and references files that are not present. Trust the actual `public/` tree and the current homepage code.

### 21.4 Intentionally not built

- No direct messages, follows, or likes. In-app notifications are one-way system messages, not a social inbox.
- No payments, subscriptions, ads, or affiliate links.
- No game-server integration or live player counts.
- No email campaign system. Supabase can send auth email, but the app does not run a newsletter.
- No native mobile app. The site is responsive web.
- No automated image moderation/classification. Moderation is human review.

---

## 22. Credits, trademarks, and licence

### 22.1 Unofficial fan project

Sea of Thieves Asia is an unofficial fan community. It is not affiliated with, endorsed by, sponsored by, or operated by Rare Ltd., Xbox Game Studios, or Microsoft Corporation. "Sea of Thieves", "Rare", "Xbox", and related names, logos, and artwork are trademarks or registered trademarks of their respective owners.

Nothing in this repository grants a licence to use Rare/Microsoft intellectual property. If you reuse or redistribute game artwork, confirm your rights first.

### 22.2 Community and tools

- Built with Next.js, React, Tailwind CSS, Supabase, Zod, `react-markdown`, `remark-gfm`, GSAP, Three.js, React Three Fiber, and `discord.js`. Each dependency keeps its own licence; review it before redistribution.
- Cinzel and Alegreya are served through `next/font/google` and are distributed under the SIL Open Font License by their respective authors.
- Thanks to the Sea of Thieves Asia community members who host voyages, moderate, write, screenshot, and report bugs.

### 22.3 Code licence

There is no `LICENSE` file in this repository. In the absence of one, the default is that the code is copyright the project maintainers and **all rights are reserved**; it is not automatically open source. If you want to reuse it, ask the maintainer for permission. If the project adopts a licence later, add a `LICENSE` file and update this section.

### 22.4 Contributing

There is no formal `CONTRIBUTING.md`. The practical contract is:

1. Keep changes scoped and explain the user-facing effect.
2. Do not rename internal role keys, database enums, routes, or Discord API values as part of a display-label change.
3. Add a migration instead of editing an applied one.
4. Run typecheck, lint, tests, and a production build before opening a pull request.
5. Do not commit secrets, `.env.local`, service-role keys, bot tokens, or personal data.
6. For security issues, use the private contact process rather than a public issue.

### 22.5 Where to go next

| Goal | Read / open |
|---|---|
| Run it locally | [Local development from zero](#7-local-development-from-zero) |
| Understand permissions | [Authentication and roles](#10-authentication-and-roles) and [Database, RLS, and storage](#9-database-rls-and-storage) |
| Change the homepage | `src/components/home/home-page.tsx` and [Home page](#111-home-page) |
| Change public copy | `src/lib/content/site-config.ts` |
| Add or change an API | [API reference](#13-api-reference) and the matching `src/app/api/**/route.ts` |
| Operate the site | [Operations runbook](#18-operations-runbook) |
| Deploy | [Deployment](#17-deployment) and [`docs/DEPLOY_HOSTINGER.md`](docs/DEPLOY_HOSTINGER.md) |
| Receive/hand over the project | [`HANDOVER.md`](HANDOVER.md) and [`docs/GO_LIVE_CHECKLIST.md`](docs/GO_LIVE_CHECKLIST.md) |
| Debug a failure | [Troubleshooting](#20-troubleshooting) |

---

*Last reviewed 2026-11-30 for handover. If the code and this document disagree, the code wins; please update the README in the same change.*
