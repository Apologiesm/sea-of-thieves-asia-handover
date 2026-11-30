-- 0067: Discord server membership state used by the sign-in gate.
--
-- Only the server may write this table. Members may read their own row so the
-- proxy can decide whether protected account actions are available yet.
begin;

create table public.discord_memberships (
  user_id uuid primary key references auth.users (id) on delete cascade,
  guild_id text not null check (guild_id ~ '^[0-9]{17,20}$'),
  is_member boolean not null default false,
  checked_at timestamptz not null default now()
);

alter table public.discord_memberships enable row level security;

create policy "discord_memberships_select_own"
  on public.discord_memberships
  for select
  to authenticated
  using (auth.uid() = user_id);

revoke all on table public.discord_memberships from anon;
revoke all on table public.discord_memberships from public;
revoke all on table public.discord_memberships from authenticated;
grant select (user_id, is_member, checked_at)
  on table public.discord_memberships to authenticated;
grant all on table public.discord_memberships to service_role;

comment on table public.discord_memberships is
  'Server-verified Discord guild membership. Users can read only their own row; only the service role writes it.';
comment on column public.discord_memberships.checked_at is
  'Last time the Discord API confirmed membership.';

commit;
