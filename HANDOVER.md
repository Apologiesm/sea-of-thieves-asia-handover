# Sea of Thieves Asia — handover guide

**Start here if you are receiving, deploying, or taking over this project.**

This is a complete source handover for the Sea of Thieves Asia community platform. It is written for a developer or technical operator who did not build the site.

> Sea of Thieves Asia is an unofficial fan community. It is not affiliated with, endorsed by, or connected to Rare, Xbox, Microsoft, or Sea of Thieves. Sea of Thieves and related marks belong to their respective owners.

---

## 1. What is in this repository

- The complete Next.js 16 application source.
- 85 SQL migration files numbered through `0087` (numbers `0017` and `0021` do not exist).
- 20 pgTAP database test files and 20 Node test files.
- Public images, fonts, and design assets.
- `.env.example` with every environment variable name.
- Deployment, security, QA, Discord, registration, and owner-setup notes in `docs/`.
- This handover guide and the documents it links to.

This repository and the provided archive exclude:

- `node_modules/` — reinstall with `npm ci`.
- `.next/` — rebuild with `npm run build`.
- `.env.local` — create your own from `.env.example`. No secrets are included.
- `.vercel/` — local Vercel project link.
- `supabase/.temp/` — local Supabase CLI state.
- Logs, coverage output, and editor/OS junk.

This is a clean handover repository with a fresh, single-commit history. The original development history is separate and is not required to build, deploy, or maintain the site. The downloadable archive excludes `.git`; clone this repository or import the archive into the client-owned repository. Do not copy a local `.git` directory between machines.

---

## 2. Current state — read this before promising “done”

| Area | State |
|---|---|
| Application source | Complete and buildable |
| Local verification | `npm test` 110/110, pgTAP 340/340, typecheck, lint (0 errors, 3 existing warnings), production build, and local smoke 14/14 passed on 2026-11-30 |
| Hosted database | The hosted Supabase project was brought to migration `0087` on 2026-11-30; all `0065`–`0087` migrations applied successfully |
| Hosted smoke test | **Partial.** On 2026-11-30 `/api/health` returned `200`, public routes and assets returned `200`, and no runtime errors appeared in the sampled window. A hosted OAuth round-trip, member upload, cron execution, and destructive admin flow were not tested |
| Hosting | Live on Vercel at `https://sea-of-thieves-asia.vercel.app`; the client is evaluating Hostinger and that cutover is not complete |
| Domain | `seaofthievesasia.com` is the intended domain; confirm registration and DNS ownership |
| Contact/social placeholders | Still need real client values before final handover and announcement |
| Error tracking | No Sentry/error-tracking integration is installed |
| Staging | No separate staging database is configured yet |
| Licence/IP | No `LICENSE` file; ownership/licence must be agreed in writing |

**The hosted database is at `0087` as of 2026-11-30.** If you restore an older database or create a new one, apply `0065`–`0087` before deploying. The application expects those tables, columns, triggers, and notification kinds.

---

## 3. Five-minute local run

Prerequisites: Node.js 22, npm, Docker, and the Supabase CLI (installed through the project’s dev dependency).

```bash
npm ci
cp .env.example .env.local
# Start Docker, then:
npx supabase start
# Copy the local URL, anon key, and service-role key printed by the command into .env.local
npx supabase db reset
npm run dev
```

Open `http://localhost:3000`. The database starts empty; there is no seeded admin and no default password.

Create the first Guardian:

```bash
npm run owner:bootstrap
```

Fill the `OWNER_LOGIN_*` values in `.env.local` first. See `docs/OWNER_SETUP.md` and README §7.6.

Run the checks:

```bash
npm test
npm run supabase:test
npm run typecheck
npm run lint
npm run build
# With a production server running on port 3001:
npm run smoke -- http://127.0.0.1:3001
```

---

## 4. Production deployment — shortest safe path

1. **Create/confirm the Supabase project.** Use Singapore for an Asia audience unless latency tests say otherwise.
2. **Back up the existing database** if this is not a brand-new project.
3. **Apply every migration** from `0001` through `0087` in order. Never hand-edit a hosted schema to “catch up.”
4. **Create the hosting app.** On Hostinger this must be a Web Apps/Node.js app on the Business plan or higher — not VPS, not the basic WordPress plan.

> **Deployment:** this repository uses CI checks only; it contains no hosting credentials and no automatic deploy workflow. Production is deployed manually to Vercel, and the hosted database is at `0087`. Repeat deployments require the full checks and release checklist. A Hostinger cutover still needs its environment, cron jobs, and smoke test.
5. **Set all environment variables** from `.env.example`. `NEXT_PUBLIC_*` values are baked in at build time.
6. **Build and deploy** with Node 22. The host must run `npm ci && npm run build` and start the Next.js server.
7. **Configure the domain** and SSL. Update `NEXT_PUBLIC_SITE_URL` to the final `https://` origin.
8. **Update Supabase Auth**: Site URL and redirect URLs. The Discord OAuth callback is the Supabase callback, not the site callback.
9. **Configure the two cron jobs** in the host panel. `vercel.json` only works on Vercel.
10. **Create the first Guardian**, then disable the temporary owner login.
11. **Run the smoke test** and complete the manual checks in `docs/GO_LIVE_CHECKLIST.md`.

Detailed guide: [`docs/DEPLOY_HOSTINGER.md`](docs/DEPLOY_HOSTINGER.md).  
Fallback comparison: Vercel is the best technical fit; Netlify is the closest managed alternative. Hostinger VPS is only appropriate if the operator is willing to run the server.

### Why hosting is not “upload the folder”

This is a server-rendered Next.js application. It needs a Node.js process, environment variables, a Postgres database, and scheduled jobs. Uploading files to `public_html` on a PHP/WordPress plan will not run it.

---

## 5. Accounts and access the client must own

The client should own these accounts. The developer should be added as an administrator, not use the client’s password.

- Domain registrar and DNS
- Hosting account (Hostinger Business or Netlify)
- Supabase organization and project
- GitHub organization/repository
- Discord server and Discord developer application
- Business email
- Monitoring/error-tracking account
- Billing for hosting, database, domain, and email

At handover, rotate every secret the developer saw, remove temporary access, and confirm at least two client owners can recover each account. See `docs/GO_LIVE_CHECKLIST.md`.

---

## 6. First Guardian and roles

Internal role keys do not match display labels:

| Display | Internal key |
|---|---|
| Pirate | `member` |
| Partner | `moderator` |
| Staff | `admin` |
| Guardian | `owner` |

The first Guardian is created deliberately: sign in with Discord once, then grant `owner` to that auth user in Supabase SQL. After that, use `/admin/users`. The last Guardian cannot be demoted.

Never leave `OWNER_LOGIN_ENABLED=true` in normal operation. It is a bootstrap/recovery entrance, not a permanent login method.

---

## 7. Replace before public launch

These are known placeholders or policy decisions, not code bugs:

- Contact email and social links in `src/lib/content/site-config.ts`.
- Privacy/security contact details.
- Domain and `NEXT_PUBLIC_SITE_URL`.
- Supabase Auth Site URL and redirect allow-list.
- Discord OAuth redirect URI and bot configuration, if used.
- Error-tracking DSN/API key and uptime monitor.
- Backups and retention plan.
- Licence/IP terms and account ownership.
- Content moderation owner and response process.

The site intentionally hides placeholder contact links rather than showing broken links. That means a fresh deploy can look “missing contact details” until the real values are added.

---

## 8. Known limitations to disclose

Read README §21 for the full list. The main handover risks are:

- Hosted migrations are behind the code.
- No staging database.
- Rate limits are in-memory per process, not shared across instances.
- No app-level MFA; require MFA on Discord for Staff/Guardian.
- Some less-used forms still use hand-written `fetch` calls.
- A timed-out create can be retried into a duplicate in a narrow window.
- External cover media is hotlinked and can disappear.
- No per-account storage quota.
- No automated image moderation; moderation is human review.
- `three`, `gsap`, and `@react-three/fiber` remain in dependencies but are unused.
- Feature flags are navigation conveniences, not authorization boundaries.

These are documented honestly so the next developer does not discover them by accident.

---

## 9. Ten-minute developer tour

1. Open `README.md` — feature tour, stack, architecture, repository map.
2. Open the public site: `/`, `/events`, `/announcements`, `/gallery`, `/community`, `/about`.
3. Sign in with a test Discord account; show `/notifications` and profile settings.
4. Show event registration/crew flow and the organizer export.
5. Show `/admin/gallery` moderation and `/admin/users` role management.
6. Open Supabase: tables, RLS policies, `supabase/migrations/`, `supabase/tests/`.
7. Run `npm test`, `npm run typecheck`, and `npm run supabase:test`.
8. Show `docs/DEPLOY_HOSTINGER.md` and `docs/GO_LIVE_CHECKLIST.md`.

---

## 10. If you are the next developer

Read in this order:

1. `README.md` §4–6 (stack, architecture, repository map).
2. `docs/DEVELOPER_HANDOVER.md` (this handover’s technical summary).
3. `README.md` §9–10 (database/RLS and auth/roles).
4. `src/lib/m8/auth.ts`, `src/proxy.ts`, and `src/lib/supabase/` (request/auth boundary).
5. `supabase/migrations/` and `supabase/tests/` (schema and policy tests).
6. `docs/security-audit.md`, `docs/qa-report.md`, and README §21 (known gaps).

---

## 11. Ownership and licence

There is no `LICENSE` file. In the absence of one, the code is copyright the project maintainers and all rights are reserved. The client’s right to use, modify, and transfer the code must be agreed in writing.

Recommended: a short written agreement that covers code ownership/licence, domain and account ownership, data ownership, confidentiality, support scope, and handover/exit. Do not rely on “they have the accounts” as a licence.

---

## 12. Document index

| Document | Use |
|---|---|
| `README.md` | Full project guide: features, stack, schema, API, tests, operations |
| `docs/DEVELOPER_HANDOVER.md` | Technical orientation and maintenance guide |
| `docs/DEPLOY_HOSTINGER.md` | Step-by-step Hostinger Business deployment |
| `docs/GO_LIVE_CHECKLIST.md` | Pre-launch and handover checklist |
| `docs/CLIENT_HANDOVER.md` | Plain-language client ownership and support guide |
| `docs/REGISTRATION_DEPLOYMENT.md` | Registration/export implementation report |
| `docs/security-audit.md` | Point-in-time security review and residual risks |
| `docs/OWNER_SETUP.md` | First Guardian/bootstrap |
| `docs/DISCORD_DEPLOYMENT.md` | Discord OAuth, bots, and role sync |
| `.env.example` | Every environment variable name |

---

*Prepared for handover on 2026-11-30. If the code and this document disagree, the code wins; update this document in the same change.*