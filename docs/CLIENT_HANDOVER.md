# Client handover — plain-language guide

This document is for the client. It explains what you own, what you are paying for, what is included, and what still needs a person after launch.

## 1. What you are receiving

A complete website source package for **Sea of Thieves Asia**, a community platform for events, announcements, galleries, member profiles, registrations, and moderation.

- The website code and design assets.
- The database structure and security rules (85 migration files, numbered through `0087`).
- Automated tests and deployment documentation.
- A developer handover guide.

The package does **not** include hosting, the domain, Supabase, Discord, email, or other paid services. Those are separate accounts in your name.

## 2. Accounts you should own

Keep ownership and billing in your name. Add the developer as an administrator; do not give out your password.

| Account | Why |
|---|---|
| Domain registrar / DNS | Your public address and email records |
| Vercel (current), Hostinger, or Netlify | Runs the website |
| Supabase | Database, login, file storage |
| GitHub | Source code and deployment history |
| Discord server and developer app | Member login and community integrations |
| Business email | Contact and security messages |
| Monitoring / error tracking | Tells someone when the site breaks |

At least two trusted people at the client should be able to recover each account.

## 3. What to pay for

For a small community launch, expect these separate services:

- **Hosting:** Vercel is the current production host. Hostinger Website Hosting **Business** (with Node.js/Web Apps) or Netlify are the migration options.
- **Database:** Supabase free tier may be enough to start; a paid plan is recommended for backups and production limits.
- **Domain:** annual registration/renewal.
- **Email:** business email, if you want `hello@` instead of a personal address.
- **Monitoring:** a small uptime/error-tracking service, or a paid care plan that includes it.

Do not buy a VPS for this project unless the person managing it is prepared to run a Linux server. A VPS is not a managed website host.

## 4. What “go live” involves

The website is not published by uploading a folder. The production site is currently live on Vercel. This deployment has completed the database, hosting, environment, and first-Guardian setup; domain/DNS, Discord redirect verification, and the account-level smoke test still need confirmation. The full safe order is:

1. Create the database and apply all schema migrations.
2. Create the hosting app and connect the source repository.
3. Add the secret keys and settings.
4. Point the domain and enable HTTPS.
5. Configure Discord login redirects.
6. Create the first Guardian (site owner) account.
7. Test login, events, gallery, admin, exports, and scheduled jobs.
8. Switch the domain only after the tests pass.

The detailed checklist is in `docs/GO_LIVE_CHECKLIST.md`.

## 5. What is not finished yet

Be explicit with the client about these:

- The hosted database is now at migration `0087`.
- No hosted end-to-end smoke test has been completed; only `/api/health`, public pages, and assets have been checked.
- The site currently has placeholder contact/social details.
- Error tracking and uptime monitoring still need to be connected.
- The production site is live on Vercel. The custom domain, Hostinger cutover, and final DNS ownership still need confirmation.
- The code licence/IP terms need to be agreed in writing.

The project is buildable, tested locally, and deployed to production. It is not honest to call it “fully verified” until the hosted login, upload, cron, and admin checks pass.

## 6. What still needs a person

Managed hosting handles servers and certificates. It does not fix application bugs, review reports, answer users, or restore a database by itself.

Ongoing work includes:

- Reviewing events, gallery submissions, reports, and comments.
- Responding to login or Discord problems.
- Applying security/dependency updates.
- Checking backups and alerts.
- Restoring data if something goes wrong.
- Renewing the domain and paying bills.

If nobody on the client side can do this, appoint a named maintainer and agree a monthly support arrangement. A community site with accounts and uploads cannot be truly zero-maintenance.

## 7. Security rules

- Never send passwords, service-role keys, or bot tokens in chat or email.
- Use a password manager and invite the developer as their own user.
- Turn on multi-factor authentication for Discord, GitHub, Supabase, Hostinger, and the domain registrar.
- Staff/Guardian Discord accounts must use MFA.
- Keep `OWNER_LOGIN_ENABLED=false` after the first Guardian is created.
- Remove the developer’s access when the transition period ends, and rotate secrets.

## 8. First 30 days

- **Day 0:** staging deploy, migrations, smoke test, backups, monitoring.
- **Day 1:** domain cutover, Discord login test, first Guardian, cron test.
- **Week 1:** review reports, gallery queue, broken links, mobile performance.
- **Week 2:** confirm backups, error alerts, and update process.
- **Week 4:** review hosting/database usage, costs, and moderation workload.

## 9. Ownership and licence

The project currently has no open-source licence; all rights are reserved by default. The client’s right to use, modify, host, and transfer the code must be stated in a written agreement. “We have the hosting account” is not the same as owning the code.

Recommended agreement points: code ownership/licence, domain/account ownership, data ownership, confidentiality, support scope, response expectations, and handover/exit.

## 10. Unofficial fan project

Sea of Thieves Asia is an unofficial fan community. It is not affiliated with, endorsed by, or connected to Rare, Xbox, Microsoft, or Sea of Thieves. Sea of Thieves and related marks belong to their respective owners. Do not describe the site as “official” without written permission.

---

*For the technical handover, start with `HANDOVER.md` and `README.md`.*