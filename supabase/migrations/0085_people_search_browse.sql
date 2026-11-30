-- People pickers should be useful before the first keystroke. Both search
-- functions now accept an empty query and return a short, alphabetically
-- sorted page. Typing narrows the same server-side search. The caps keep a
-- staff browse from turning into an unbounded profile dump.

begin;

create or replace function public.search_event_crew_candidates(p_event_id uuid, p_query text)
returns table(user_id uuid, display_name text, sot_gamertag text, avatar_url text)
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_actor uuid := auth.uid();
  v_query text := btrim(coalesce(p_query, ''));
  v_role text;
  v_event public.events%rowtype;
  v_is_captain boolean;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if char_length(v_query) > 64 then v_query := left(v_query, 64); end if;

  select * into v_event from public.events where id = p_event_id;
  if not found then raise exception 'event not found'; end if;
  if v_event.registration_format <> 'crew'::public.event_registration_format then
    raise exception 'this event does not use crew registration';
  end if;

  v_role := public.event_crew_manager_role(p_event_id);
  v_is_captain := exists (
    select 1 from public.event_crews c where c.event_id = p_event_id and c.captain_id = v_actor
  );

  if v_role is null then
    if not v_is_captain then raise exception 'crew management permission required'; end if;
    if v_event.registration_closes_at is null or clock_timestamp() >= v_event.registration_closes_at then
      raise exception 'registration has closed';
    end if;
  end if;

  return query
  select
    p.id,
    coalesce(nullif(p.display_name, ''), 'Pirate')::text,
    p.sot_gamertag,
    case when p.avatar_roster_visible then p.avatar_url else null end
  from public.profiles p
  where p.id <> v_actor
    and nullif(btrim(p.sot_gamertag), '') is not null
    and (
      v_query = ''
      or position(lower(v_query) in lower(coalesce(p.display_name, ''))) > 0
      or position(lower(v_query) in lower(p.sot_gamertag)) > 0
    )
    and not exists (
      select 1 from public.event_registrations r
      where r.event_id = p_event_id and r.user_id = p.id
        and r.status = 'registered'::public.registration_status
    )
    and not exists (
      select 1 from public.event_crew_members m
      where m.event_id = p_event_id and m.user_id = p.id and m.removed_at is null
    )
  order by lower(coalesce(p.display_name, '')), p.id
  limit 50;
end;
$function$;

revoke all on function public.search_event_crew_candidates(uuid, text) from public, anon;
grant execute on function public.search_event_crew_candidates(uuid, text) to authenticated;

create or replace function public.search_people_for_roles(
  p_query text,
  p_limit integer default 50
)
returns table (
  id uuid,
  display_name text,
  avatar_url text,
  sot_gamertag text,
  discord_username text,
  has_discord boolean,
  roles text[]
)
language plpgsql
stable
security definer
set search_path = public, auth
as $function$
declare
  v_query text := btrim(coalesce(p_query, ''));
  v_is_owner boolean := public.is_owner_role();
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 50);
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'staff access required';
  end if;

  if char_length(v_query) > 64 then
    v_query := left(v_query, 64);
  end if;

  return query
  select
    p.id,
    coalesce(nullif(p.display_name, ''), 'Pirate')::text,
    p.avatar_url,
    nullif(p.sot_gamertag, '')::text,
    nullif(coalesce(u.raw_user_meta_data ->> 'global_name', u.raw_user_meta_data ->> 'user_name'), '')::text,
    coalesce(u.raw_app_meta_data ->> 'provider', '') = 'discord'
      or (u.raw_user_meta_data ? 'provider_id'),
    coalesce(
      (
        select array_agg(ur.role::text order by ur.role::text)
        from public.user_roles ur
        where ur.user_id = p.id
      ),
      array['member']::text[]
    )
  from public.profiles p
  left join auth.users u on u.id = p.id
  where v_query = ''
     or position(lower(v_query) in lower(coalesce(p.display_name, ''))) > 0
     or position(lower(v_query) in lower(coalesce(p.sot_gamertag, ''))) > 0
     or position(lower(v_query) in lower(coalesce(u.raw_user_meta_data ->> 'user_name', ''))) > 0
     or position(lower(v_query) in lower(coalesce(u.raw_user_meta_data ->> 'global_name', ''))) > 0
     or (v_is_owner and p.discord_id = v_query)
  order by lower(coalesce(p.display_name, '')), p.id
  limit v_limit;
end;
$function$;

revoke all on function public.search_people_for_roles(text, integer) from public, anon;
grant execute on function public.search_people_for_roles(text, integer) to authenticated;

notify pgrst, 'reload schema';

commit;
