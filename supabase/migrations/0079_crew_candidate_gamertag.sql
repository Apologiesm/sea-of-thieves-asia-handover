-- Crew candidate search returns the gamertag it already searches, so a
-- captain can tell two similarly named Pirates apart. Only event crew managers
-- and captains can call this, and no contact or private profile field is
-- returned.

begin;

drop function if exists public.search_event_crew_candidates(uuid, text);

create function public.search_event_crew_candidates(p_event_id uuid, p_query text)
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
  if char_length(v_query) < 2 then raise exception 'search requires at least two characters'; end if;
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
      position(lower(v_query) in lower(coalesce(p.display_name, ''))) > 0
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
  limit 8;
end;
$function$;

revoke all on function public.search_event_crew_candidates(uuid, text) from public, anon;
grant execute on function public.search_event_crew_candidates(uuid, text) to authenticated;

notify pgrst, 'reload schema';

commit;
