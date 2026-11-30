# Discord Integration — Local and Hosted Setup

This document covers the full Discord setup: OAuth sign-in, guild membership
gating, website role sync, `/webrole`, the Discord feed, and outbound webhooks.

Do not put bot tokens or client secrets in this file or in Git. They belong in
`.env.local` for local development and in the hosting provider environment for
production.

## Current configuration

Checked against the live Discord API:

| Item | Value | Status |
| --- | --- | --- |
| OAuth sign-in application | `SOTA` — `1573379257021763754` | Hosted Supabase provider |
| Membership / bot application | `Larinna` — `1006607722562715669` | In the guild |
| Guild | `Sea of Thieves Asia` — `902102549144948746` | Bot is a member |
| Admin role | `Admin` — `1219787763893932183` | Found in guild |
| Owner role | `Guardian` — `903375550620508230` | Found in guild |
| Server Members Intent | Enabled | Required for role sync and feed |
| `/webrole` and `/sotafeed` | Registered in the guild | Working |
| OAuth redirect URIs | Local and hosted Supabase callbacks | Configured |

The OAuth application and the membership bot can be different Discord
applications. The website signs in with the OAuth application configured in
Supabase; the bot listed here is already in the guild and performs membership
checks, role sync, and bot commands. Keep `DISCORD_BOT_TOKEN` and
`DISCORD_CLIENT_ID` matched to the bot application for those scripts. Do not
put either OAuth secret in a `NEXT_PUBLIC_*` variable.

## How authentication works

```text
Browser
  -> https://your-site.com
  -> hosted Supabase Auth
  -> Discord OAuth
  -> https://<project-ref>.supabase.co/auth/v1/callback
  -> https://your-site.com/auth/callback
```

The membership check does not use OAuth guild scopes. After sign-in, the
Next.js server asks the Discord bot API whether the Discord user is in the
configured guild:

```text
GET /api/v10/guilds/902102549144948746/members/<discord-user-id>
```

That single-member lookup does **not** require Server Members Intent. Listing
all members, which role sync and the feed bot use, does require it.

## 1. OAuth redirects

The hosted callback is already configured for the production OAuth app. Confirm
it after changing domains or applications.

In the Discord Developer Portal:

1. Open application `1006607722562715669` (`Larinna`).
2. Go to **OAuth2** -> **Redirects**.
3. Add the local callback:

```text
http://127.0.0.1:54321/auth/v1/callback
```

4. Add the hosted Supabase callback when the hosted project exists:

```text
https://<project-ref>.supabase.co/auth/v1/callback
```

5. Save.

The local callback uses `127.0.0.1`, not `localhost`, because local Supabase
sets its external auth URL to `http://127.0.0.1:54321/auth/v1`.

Do not add the website callback here. Discord only redirects to Supabase;
Supabase redirects to the website.

## 2. Local setup

Required `.env.local` values:

```env
DISCORD_CLIENT_ID=1006607722562715669
DISCORD_CLIENT_SECRET=<Discord OAuth2 client secret>
DISCORD_BOT_TOKEN=<Discord bot token>
DISCORD_GUILD_ID=902102549144948746
DISCORD_ADMIN_ROLE_ID=1219787763893932183
DISCORD_OWNER_ROLE_ID=903375550620508230
DISCORD_COMMAND_SECRET=<long random secret>
DISCORD_EVENTS_SECRET=<long random secret>
CRON_SECRET=<long random secret>
NEXT_PUBLIC_SITE_URL=http://localhost:3000
SUPABASE_SERVICE_ROLE_KEY=<local service role key>
```

After changing OAuth credentials, restart local Supabase:

```bash
npm run supabase:stop
npm run supabase:start
npm run dev
```

Check the bot and redirects:

```bash
npm run discord:check
```

The check should pass once the local OAuth callback is added. You can also use
the Guardian passphrase form at `/login`; that flow does not require Discord
OAuth.

## 3. Hosted Supabase

For a client who is not on your network, use a hosted Supabase project. Your
local Docker Supabase is not reachable from their browser.

1. Create or select the hosted Supabase project.
2. Note the project reference, for example `abcdefghijklmnop`.
3. Apply the migrations:

```bash
supabase link --project-ref <project-ref>
supabase db push
```

4. In the Discord Developer Portal, add:

```text
https://<project-ref>.supabase.co/auth/v1/callback
```

5. In hosted Supabase, open **Authentication** -> **Sign In / Providers** ->
   **Discord**, enable it, and enter the same Client ID and Client Secret.
6. Open **Authentication** -> **URL Configuration** and set:

```text
Site URL:     https://your-production-domain.com
Redirect URL: https://your-production-domain.com/auth/callback
```

Keep localhost redirects there only if you also develop locally.

7. Set the production environment variables in Vercel.
8. Redeploy after changing environment variables.

`NEXT_PUBLIC_SITE_URL` must be the exact public origin, including `https` and
the correct `www` or apex domain. A mismatch causes login redirects to the
wrong host.

## 4. Production environment

Vercel:

```env
NEXT_PUBLIC_SITE_URL=https://your-production-domain.com
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<hosted anon or publishable key>
SUPABASE_SERVICE_ROLE_KEY=<hosted service role key>
DISCORD_BOT_TOKEN=<bot token>
DISCORD_CLIENT_ID=1006607722562715669
DISCORD_GUILD_ID=902102549144948746
DISCORD_ADMIN_ROLE_ID=1219787763893932183
DISCORD_OWNER_ROLE_ID=903375550620508230
DISCORD_COMMAND_SECRET=<command secret>
DISCORD_EVENTS_SECRET=<events secret>
CRON_SECRET=<cron secret>
```

The bot/scripts use the Larinna application and token above. Hosted Supabase
stores the separate SOTA OAuth client id and secret in its own dashboard; keep
those values out of `NEXT_PUBLIC_*` variables and out of Git.

## 5. Bot hosting

The sign-in membership gate does not need a long-running bot process. The
website calls Discord directly with the bot token.

`/webrole`, `/sotafeed`, and role sync need the bot processes or scheduled
endpoint. Run them on a persistent host such as a VPS, Railway, or Fly.io — not
on Vercel serverless functions.

Bot host environment must include:

```env
DISCORD_BOT_TOKEN=<bot token>
DISCORD_CLIENT_ID=1006607722562715669
DISCORD_GUILD_ID=902102549144948746
DISCORD_ADMIN_ROLE_ID=1219787763893932183
DISCORD_OWNER_ROLE_ID=903375550620508230
DISCORD_COMMAND_SECRET=<command secret>
DISCORD_EVENTS_SECRET=<events secret>
NEXT_PUBLIC_SITE_URL=https://your-production-domain.com
SUPABASE_SERVICE_ROLE_KEY=<hosted service role key>
```

Run both processes:

```bash
npm run bot:webrole
npm run bot:announcements
```

With PM2:

```bash
pm2 start npm --name sot-webrole -- run bot:webrole
pm2 start npm --name sot-feed -- run bot:announcements
pm2 save
```

Invite the bot with the `bot` and `applications.commands` scopes. For the feed,
grant **View Channels** and **Read Message History** in the channels it reads.
The current bot has Administrator; reduce it to those permissions when
convenient. It does not need Manage Roles because it changes website roles,
not Discord roles.

## 6. Website roles and sync

The Discord roles map as follows:

- `DISCORD_OWNER_ROLE_ID` -> website `owner` (Guardian)
- `DISCORD_ADMIN_ROLE_ID` -> website `admin` (Staff)
- everyone else -> website `member` (Pirate)
- existing website Partners are preserved

Trigger role sync with:

```text
GET https://your-production-domain.com/api/cron/sync-discord-roles
Authorization: Bearer <CRON_SECRET>
```

It is not scheduled in `vercel.json`. Use an external scheduler such as
GitHub Actions or cron-job.org, or run it manually after role changes.

Role sync can demote anyone who is not an Admin or Guardian in Discord. Do not
run it until the Discord roles are assigned correctly.

## 7. Discord feed and outbound posts

In the Discord server, run:

```text
/sotafeed add channel:#your-channel label:Announcements limit:5
/sotafeed enable
/sotafeed list
```

The bot needs View Channels and Read Message History. The announcements bot
polls every 60 seconds and writes posts to the website feed.

For outbound posts from the website to Discord, open `/admin/control` and set
the Discord incoming webhook URL, then enable `discordAutoPost`. This webhook is
separate from the bot token.

## 8. Verification checklist

- [ ] Discord OAuth2 redirect includes the local and/or hosted Supabase callback.
- [ ] Hosted Supabase Discord provider uses the SOTA OAuth client ID and secret, not the bot application.
- [ ] Supabase Site URL and redirect allowlist use the public site origin.
- [ ] `NEXT_PUBLIC_SITE_URL` matches that origin.
- [ ] DISCORD_GUILD_ID matches the invite guild and the bot is in that guild.
- [ ] Bot is in guild `902102549144948746`.
- [ ] `npm run discord:check` passes (run where the bot env exists).
- [ ] Non-member signs in, sees `/join-discord`, joins, and "Check again" succeeds.
- [ ] Member signs in and reaches the site with Discord username/avatar.
- [ ] `/webrole member:@user role:admin` succeeds for an owner.
- [ ] Role sync returns `ok: true`.
- [ ] `/sotafeed add` and `/sotafeed enable` update the website feed.
- [ ] Outbound webhook posts from `/admin/control`.

## 9. Troubleshooting

**401 from Discord** — token is invalid or revoked. Reset it in the Developer
Portal and update the environment. Do not paste it into chat.

**404 membership** — the user is not in the guild, or the bot is not in the
guild configured by DISCORD_GUILD_ID. Run npm run discord:check; it reports the
bot application, guild name, role ids, and member-listing access. A bot in the
wrong guild cannot verify real members.

**Member is in the server but the site says not joined** — check the configured
guild id against the invite guild, confirm the bot is in that same guild, and
confirm the Discord account id on the profile matches the signed-in OAuth
identity. Re-run npm run discord:check after changing environment values.

**403 member listing** — enable Server Members Intent.

**`redirect_uri` mismatch** — the callback in Discord must exactly match the
Supabase callback, including `http` vs `https`, port, and trailing slash.

**Login returns to the wrong host** — `NEXT_PUBLIC_SITE_URL`, Supabase Site URL,
and the redirect allowlist must all use the same public origin.

**Bot commands missing** — the bot token and `DISCORD_CLIENT_ID` must belong to
the same application. Restart the bot after changing either value.

**Feed empty** — run `/sotafeed list`; check the bot can view the channel and
read message history; confirm the feed is enabled.

