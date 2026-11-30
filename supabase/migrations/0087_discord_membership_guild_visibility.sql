-- 0087: The sign-in gate compares the cached row with the configured guild.
--
-- Guild ids are public, and the row is still restricted to the signed-in user.
begin;

grant select (user_id, guild_id, is_member, checked_at)
  on table public.discord_memberships to authenticated;

comment on column public.discord_memberships.guild_id is
  'Discord guild that produced this cached membership result.';

commit;
