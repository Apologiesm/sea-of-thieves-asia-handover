-- Roster search: event managers can find a Pirate by display name or
-- Sea of Thieves gamertag. The gamertag is already visible to event managers
-- on registration rows and is never exposed by a public member directory.

begin;

drop function if exists public.get_event_roster(uuid);

create function public.get_event_roster(p_event_id uuid)
returns table (
  user_id uuid,
  display_name text,
  sot_gamertag text,
  avatar_url text,
  status public.registration_status,
  checked_in_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.has_event_permission(p_event_id, 'manage_registrations') then
    raise exception 'registration management permission required';
  end if;

  return query
  select
    r.user_id,
    coalesce(nullif(p.display_name, ''), 'Pirate')::text,
    nullif(p.sot_gamertag, '')::text,
    p.avatar_url,
    r.status,
    r.checked_in_at
  from public.event_registrations r
  left join public.profiles p on p.id = r.user_id
  where r.event_id = p_event_id
  order by (r.status = 'cancelled'), (r.checked_in_at is not null), lower(coalesce(p.display_name, ''))
  limit 500;
end;
$$;

revoke all on function public.get_event_roster(uuid) from public, anon;
grant execute on function public.get_event_roster(uuid) to authenticated;

notify pgrst, 'reload schema';

commit;
