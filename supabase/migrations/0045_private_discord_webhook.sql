-- Keep the Discord webhook out of the public site_settings read surface.
--
-- Public pages still need feature flags and Discord channel metadata, so a
-- redacted view is exposed instead of the table. The webhook is read only by
-- the service-role client in src/lib/discord/notify.ts. Guardian-only writes
-- are enforced here as well; the API already uses requireOwner().

create or replace view public.site_settings_public as
select
  key,
  case
    when key = 'discord' then value - 'outgoingWebhookUrl'
    else value
  end as value
from public.site_settings;

revoke all on public.site_settings from anon, authenticated;
revoke all on public.site_settings_public from anon, authenticated;
grant select on public.site_settings_public to anon, authenticated;

drop policy if exists "site_settings_select" on public.site_settings;
drop policy if exists "site_settings_admin_write" on public.site_settings;
create policy "site_settings_admin_write" on public.site_settings
  for all to authenticated
  using (public.is_owner_role())
  with check (public.is_owner_role());

drop policy if exists "site_layout_config_admin_write" on public.site_layout_config;
create policy "site_layout_config_admin_write" on public.site_layout_config
  for all to authenticated
  using (public.is_owner_role())
  with check (public.is_owner_role());

