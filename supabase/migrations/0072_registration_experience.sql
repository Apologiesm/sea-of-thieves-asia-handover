-- Atomic self-registration chooses registered vs. waitlisted under the event
-- lock, so two simultaneous requests cannot both take the last spot.
create or replace function public.register_for_event(p_event_id uuid)
returns public.registration_status
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_actor uuid := auth.uid();
  v_event public.events%rowtype;
  v_existing public.registration_status;
  v_active integer;
  v_target public.registration_status;
begin
  if v_actor is null then
    raise exception 'authentication required';
  end if;

  select * into v_event
  from public.events
  where id = p_event_id
  for update;

  if not found then
    raise exception 'event not found';
  end if;

  if v_event.registration_format = 'crew'::public.event_registration_format then
    raise exception 'this event uses crew registration';
  end if;

  if v_event.status <> 'published'::public.content_status
     or v_event.review_status <> 'approved'::public.event_review_status
     or v_event.registration_closes_at is null
     or clock_timestamp() >= v_event.registration_closes_at then
    raise exception 'registration is not open for this event';
  end if;

  select r.status into v_existing
  from public.event_registrations r
  where r.event_id = p_event_id and r.user_id = v_actor;

  if v_existing = 'registered'::public.registration_status then
    raise exception 'already registered' using errcode = '23505';
  end if;

  v_active := public.event_active_participant_count(p_event_id);

  if v_event.max_attendees is not null
     and v_active >= v_event.max_attendees then
    v_target := 'waitlisted'::public.registration_status;
  else
    v_target := 'registered'::public.registration_status;
  end if;

  if v_existing is null then
    insert into public.event_registrations (event_id, user_id, status)
    values (p_event_id, v_actor, v_target);
  else
    update public.event_registrations
    set status = v_target
    where event_id = p_event_id and user_id = v_actor;
  end if;

  return v_target;
end;
$function$;

revoke all on function public.register_for_event(uuid) from public, anon;
grant execute on function public.register_for_event(uuid) to authenticated;

-- Explicit export surface. It is permission-checked and intentionally limited
-- to roster fields: no email, Discord ID, or private profile data.
create or replace function public.get_event_roster_export(p_event_id uuid)
returns table (
  display_name text,
  sot_gamertag text,
  crew_name text,
  crew_role text,
  status public.registration_status,
  checked_in_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_format public.event_registration_format;
begin
  if not public.has_event_permission(p_event_id, 'manage_registrations') then
    raise exception 'registration management permission required';
  end if;

  select e.registration_format into v_format
  from public.events e
  where e.id = p_event_id;

  if not found then
    raise exception 'event not found';
  end if;

  if v_format = 'crew'::public.event_registration_format then
    return query
    select
      coalesce(nullif(p.display_name, ''), 'Pirate')::text,
      coalesce(p.sot_gamertag, '')::text,
      c.name::text,
      case
        when m.user_id = c.captain_id then 'Captain'
        when m.member_type = 'substitute'::public.event_crew_member_type then 'Substitute'
        else 'Main crew'
      end::text,
      c.status,
      m.checked_in_at
    from public.event_crews c
    join public.event_crew_members m
      on m.crew_id = c.id and m.event_id = c.event_id
    join public.profiles p on p.id = m.user_id
    where c.event_id = p_event_id
      and m.removed_at is null
    order by
      case c.status
        when 'registered'::public.registration_status then 0
        when 'waitlisted'::public.registration_status then 1
        else 2
      end,
      lower(c.name),
      (m.member_type = 'substitute'::public.event_crew_member_type),
      lower(coalesce(p.display_name, '')),
      m.user_id
    limit 1000;
  else
    return query
    select
      coalesce(nullif(p.display_name, ''), 'Pirate')::text,
      coalesce(p.sot_gamertag, '')::text,
      null::text,
      null::text,
      r.status,
      r.checked_in_at
    from public.event_registrations r
    left join public.profiles p on p.id = r.user_id
    where r.event_id = p_event_id
    order by
      case r.status
        when 'registered'::public.registration_status then 0
        when 'waitlisted'::public.registration_status then 1
        else 2
      end,
      lower(coalesce(p.display_name, '')),
      r.user_id
    limit 1000;
  end if;
end;
$function$;

revoke all on function public.get_event_roster_export(uuid) from public, anon;
grant execute on function public.get_event_roster_export(uuid) to authenticated;

notify pgrst, 'reload schema';
