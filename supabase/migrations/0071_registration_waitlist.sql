-- Waitlist behavior for solo and crew registration. Waitlisted rows do not
-- count toward capacity, do not appear on public rosters, and are promoted in
-- FIFO order when a spot opens before the registration deadline.

alter table public.event_registrations add column if not exists waitlisted_at timestamptz;
alter table public.event_crews add column if not exists waitlisted_at timestamptz;

create index if not exists event_registrations_waitlist_queue_idx
  on public.event_registrations (event_id, waitlisted_at, created_at)
  where status = 'waitlisted'::public.registration_status;

create index if not exists event_crews_waitlist_queue_idx
  on public.event_crews (event_id, waitlisted_at, created_at)
  where status = 'waitlisted'::public.registration_status;

create or replace function public.set_waitlist_timestamp()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  if new.status = 'waitlisted'::public.registration_status then
    if tg_op = 'INSERT' or old.status is distinct from new.status then
      new.waitlisted_at := clock_timestamp();
    end if;
  else
    new.waitlisted_at := null;
  end if;
  return new;
end;
$function$;

drop trigger if exists event_registrations_set_waitlist_timestamp on public.event_registrations;
create trigger event_registrations_set_waitlist_timestamp
  before insert or update of status on public.event_registrations
  for each row execute function public.set_waitlist_timestamp();

drop trigger if exists event_crews_set_waitlist_timestamp on public.event_crews;
create trigger event_crews_set_waitlist_timestamp
  before insert or update of status on public.event_crews
  for each row execute function public.set_waitlist_timestamp();

-- Keep the insert policy aligned with the new registration state.
drop policy if exists "event_registrations_insert_own" on public.event_registrations;
create policy "event_registrations_insert_own" on public.event_registrations
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and status in (
      'registered'::public.registration_status,
      'waitlisted'::public.registration_status
    )
  );

-- Gamertag is required for a waitlist request too. A waitlist entry is still a
-- commitment to attend if a spot opens.
create or replace function public.guard_event_registration_gamertag()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  if new.status in (
       'registered'::public.registration_status,
       'waitlisted'::public.registration_status
     )
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    if not exists (
      select 1 from public.profiles p
      where p.id = new.user_id and p.sot_gamertag is not null
    ) then
      raise exception 'Sea of Thieves gamertag is required to register for this event';
    end if;
  end if;
  return new;
end;
$function$;

create or replace function public.guard_event_crew_gamertag()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_user_id uuid;
begin
  if tg_table_name = 'event_crews' then
    if new.status not in (
      'registered'::public.registration_status,
      'waitlisted'::public.registration_status
    ) then
      return new;
    end if;
    v_user_id := new.captain_id;
  else
    if new.removed_at is not null then
      return new;
    end if;
    if tg_op = 'UPDATE' and old.removed_at is null then
      return new;
    end if;
    v_user_id := new.user_id;
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = v_user_id and p.sot_gamertag is not null
  ) then
    raise exception 'a Sea of Thieves gamertag is required to register a crew';
  end if;
  return new;
end;
$function$;

-- Capacity guard for solo registration, with a full-only waitlist path.
create or replace function public.guard_event_registration_slot()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_event public.events%rowtype;
  v_active integer;
  v_actor uuid := auth.uid();
  v_is_organizer boolean;
  v_is_staff boolean;
  v_is_helper boolean;
  v_allow_late_reinstatement boolean;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return new;
  end if;

  if new.status = 'cancelled'::public.registration_status then
    if tg_op = 'INSERT' then
      raise exception 'a new registration must be registered or waitlisted';
    end if;
    return new;
  end if;

  if new.status not in (
    'registered'::public.registration_status,
    'waitlisted'::public.registration_status
  ) then
    raise exception 'invalid registration status';
  end if;

  -- The event row lock serializes the duplicate and capacity checks.
  select *
  into v_event
  from public.events
  where id = new.event_id
  for update;

  if not found then
    raise exception 'event not found';
  end if;

  if v_event.registration_format = 'crew'::public.event_registration_format then
    if new.status = 'waitlisted'::public.registration_status then
      raise exception 'a solo waitlist is not available for a crew event';
    end if;
    raise exception 'this event uses crew registration';
  end if;

  if v_event.status <> 'published'::public.content_status
     or v_event.review_status <> 'approved'::public.event_review_status then
    raise exception 'registration is not open for this event';
  end if;

  if v_event.registration_closes_at is null then
    raise exception 'registration is not open for this event';
  end if;

  v_is_organizer := v_event.created_by = v_actor;
  v_is_staff := public.is_admin();
  v_is_helper := public.has_event_permission(new.event_id, 'manage_registrations');

  v_allow_late_reinstatement := tg_op = 'UPDATE'
    and (
      v_is_organizer
      or v_is_staff
      or v_is_helper
      or old.status = 'waitlisted'::public.registration_status
    );

  if not v_allow_late_reinstatement
     and clock_timestamp() >= v_event.registration_closes_at then
    raise exception 'registration has closed';
  end if;

  if tg_op = 'INSERT' and exists (
    select 1
    from public.event_registrations
    where event_id = new.event_id
      and user_id = new.user_id
  ) then
    raise exception 'already registered' using errcode = '23505';
  end if;

  if exists (
    select 1
    from public.event_crew_members m
    join public.event_crews c on c.id = m.crew_id
    where m.event_id = new.event_id
      and m.user_id = new.user_id
      and m.removed_at is null
      and c.status = 'registered'::public.registration_status
  ) then
    raise exception 'already registered with a crew';
  end if;

  if new.status = 'waitlisted'::public.registration_status then
    if v_event.max_attendees is null then
      raise exception 'waitlist is only available for capacity-limited events';
    end if;

    v_active := public.event_active_participant_count(new.event_id);
    if v_active < v_event.max_attendees then
      raise exception 'waitlist is only available when the event is full';
    end if;

    return new;
  end if;

  if v_event.max_attendees is not null then
    v_active := public.event_active_participant_count(new.event_id);
    if v_active >= v_event.max_attendees then
      raise exception 'event is full';
    end if;
  end if;

  return new;
end;
$function$;

create or replace function public.guard_event_registration_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_actor uuid := auth.uid();
  v_created_by uuid;
  v_closes_at timestamptz;
  v_is_organizer boolean;
  v_is_staff boolean;
  v_is_helper boolean;
  v_waitlist_promotion boolean;
  v_waitlist_exit boolean;
begin
  if new.event_id is distinct from old.event_id
     or new.user_id is distinct from old.user_id
     or new.created_at is distinct from old.created_at then
    raise exception 'registration identity cannot be changed';
  end if;

  if new.status is not distinct from old.status then
    return new;
  end if;

  if v_actor is null then
    raise exception 'authentication required';
  end if;

  select e.created_by, e.registration_closes_at
  into v_created_by, v_closes_at
  from public.events e
  where e.id = new.event_id;

  if not found then
    raise exception 'event not found';
  end if;

  v_is_organizer := v_created_by = v_actor;
  v_is_staff := public.is_admin();
  v_is_helper := public.has_event_permission(new.event_id, 'manage_registrations');
  v_waitlist_promotion := old.status = 'waitlisted'::public.registration_status
    and new.status = 'registered'::public.registration_status;
  v_waitlist_exit := old.status = 'waitlisted'::public.registration_status
    and new.status = 'cancelled'::public.registration_status;

  if not v_is_organizer and not v_is_staff and not v_is_helper then
    if old.user_id <> v_actor and not v_waitlist_promotion then
      raise exception 'registration does not belong to caller';
    end if;

    if v_closes_at is null or clock_timestamp() >= v_closes_at then
      if not v_waitlist_promotion and not v_waitlist_exit then
        raise exception 'registration changes are closed';
      end if;
    end if;
  end if;

  return new;
end;
$function$;

-- Crew membership limits: waitlisted crews may be built up, but their members
-- do not consume event capacity until the whole crew is promoted.
create or replace function public.guard_event_crew_member_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_event public.events%rowtype;
  v_crew public.event_crews%rowtype;
  v_main integer;
  v_subs integer;
  v_total integer;
  v_active integer;
  v_becomes_active boolean;
begin
  if tg_op = 'UPDATE' then
    if new.crew_id is distinct from old.crew_id
       or new.event_id is distinct from old.event_id
       or new.user_id is distinct from old.user_id
       or new.created_at is distinct from old.created_at then
      raise exception 'crew membership identity cannot be changed';
    end if;
  end if;

  select * into v_crew
  from public.event_crews
  where id = new.crew_id
  for update;
  if not found then
    raise exception 'crew not found';
  end if;

  if new.user_id = v_crew.captain_id
     and (new.member_type <> 'main'::public.event_crew_member_type or new.removed_at is not null) then
    raise exception 'the crew captain cannot be removed or demoted';
  end if;

  -- Check-in-only updates do not change membership or limits.
  if tg_op = 'UPDATE'
     and old.member_type = new.member_type
     and old.removed_at is not distinct from new.removed_at then
    return new;
  end if;

  if new.removed_at is not null then
    return new;
  end if;

  select * into v_event
  from public.events
  where id = new.event_id
  for update;
  if not found then
    raise exception 'event not found';
  end if;

  if v_event.registration_format <> 'crew'::public.event_registration_format then
    raise exception 'this event does not use crew registration';
  end if;

  if v_crew.status not in (
    'registered'::public.registration_status,
    'waitlisted'::public.registration_status
  ) then
    raise exception 'the crew is withdrawn';
  end if;

  if exists (
    select 1 from public.event_registrations r
    where r.event_id = new.event_id
      and r.user_id = new.user_id
      and r.status = 'registered'::public.registration_status
  ) then
    raise exception 'already registered individually for this event';
  end if;

  if exists (
    select 1 from public.event_crew_members m
    where m.event_id = new.event_id
      and m.user_id = new.user_id
      and m.removed_at is null
      and m.crew_id <> new.crew_id
  ) then
    raise exception 'already a member of another crew for this event';
  end if;

  select
    count(*) filter (where m.member_type = 'main'::public.event_crew_member_type),
    count(*) filter (where m.member_type = 'substitute'::public.event_crew_member_type),
    count(*)
  into v_main, v_subs, v_total
  from public.event_crew_members m
  where m.crew_id = new.crew_id
    and m.removed_at is null
    and m.user_id <> new.user_id;

  if new.member_type = 'main'::public.event_crew_member_type then
    if v_main + 1 > coalesce(v_event.crew_main_size, 0) then
      raise exception 'main crew is full';
    end if;
  else
    if not v_event.crew_substitutes_allowed then
      raise exception 'substitutes are not allowed for this event';
    end if;
    if v_subs + 1 > v_event.crew_max_substitutes then
      raise exception 'substitute slots are full';
    end if;
  end if;

  if v_total + 1 > coalesce(v_event.crew_main_size, 0) + v_event.crew_max_substitutes then
    raise exception 'crew is full';
  end if;

  if tg_op = 'INSERT' then
    v_becomes_active := true;
  else
    v_becomes_active := old.removed_at is not null;
  end if;

  if v_becomes_active
     and v_crew.status = 'registered'::public.registration_status
     and v_event.max_attendees is not null then
    v_active := public.event_active_participant_count(new.event_id);
    if v_active >= v_event.max_attendees then
      raise exception 'event is full';
    end if;
  end if;

  return new;
end;
$function$;

-- Crew status guard: waitlisted -> registered must fit; registered -> waitlisted
-- would silently surrender a guaranteed spot, so it is not a client transition.
create or replace function public.guard_event_crew_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_event public.events%rowtype;
  v_members integer;
  v_active integer;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.status not in (
    'registered'::public.registration_status,
    'waitlisted'::public.registration_status
  ) then
    return new;
  end if;

  select * into v_event
  from public.events
  where id = new.event_id
  for update;
  if not found then
    raise exception 'event not found';
  end if;
  if v_event.registration_format <> 'crew'::public.event_registration_format then
    raise exception 'this event does not use crew registration';
  end if;

  if new.status = 'waitlisted'::public.registration_status then
    if old.status = 'registered'::public.registration_status then
      raise exception 'a registered crew cannot move itself to the waitlist';
    end if;
    if v_event.max_attendees is null then
      raise exception 'waitlist is only available for capacity-limited events';
    end if;

    select count(*)
    into v_active
    from public.event_registrations r
    where r.event_id = new.event_id
      and r.status = 'registered'::public.registration_status;

    select count(*)
    into v_members
    from public.event_crew_members m
    where m.crew_id = new.id and m.removed_at is null;

    -- Crew members are not counted as active while the crew is waitlisted, so
    -- compare against the other active participants only.
    v_active := public.event_active_participant_count(new.event_id);
    if v_active < v_event.max_attendees then
      raise exception 'waitlist is only available when the event is full';
    end if;

    return new;
  end if;

  if exists (
    select 1
    from public.event_crew_members m
    join public.event_registrations r
      on r.event_id = m.event_id and r.user_id = m.user_id
    where m.crew_id = new.id
      and m.removed_at is null
      and r.status = 'registered'::public.registration_status
  ) then
    raise exception 'a crew member is already registered individually for this event';
  end if;

  select count(*) into v_members
  from public.event_crew_members m
  where m.crew_id = new.id and m.removed_at is null;

  if v_event.max_attendees is not null then
    v_active := public.event_active_participant_count(new.event_id) + v_members;
    if v_active > v_event.max_attendees then
      raise exception 'event is full';
    end if;
  end if;

  return new;
end;
$function$;

-- Creating a crew when the event is full now creates a waitlisted crew instead
-- of failing. A not-full event still starts as registered.
create or replace function public.create_event_crew(p_event_id uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_actor uuid := auth.uid();
  v_event public.events%rowtype;
  v_name text := btrim(coalesce(p_name, ''));
  v_crew_id uuid;
  v_active integer;
  v_waitlisted boolean := false;
begin
  if v_actor is null then
    raise exception 'authentication required';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 60 then
    raise exception 'crew name must be between 1 and 60 characters';
  end if;

  select * into v_event from public.events where id = p_event_id for update;
  if not found then
    raise exception 'event not found';
  end if;

  if v_event.registration_format <> 'crew'::public.event_registration_format then
    raise exception 'this event does not use crew registration';
  end if;
  if v_event.status <> 'published'::public.content_status
     or v_event.review_status <> 'approved'::public.event_review_status then
    raise exception 'crew registration is not open for this event';
  end if;
  if v_event.registration_closes_at is null then
    raise exception 'crew registration is not open for this event';
  end if;
  if clock_timestamp() >= v_event.registration_closes_at then
    raise exception 'registration has closed';
  end if;

  if exists (select 1 from public.event_crews c where c.event_id = p_event_id and c.captain_id = v_actor) then
    raise exception 'you already have a crew for this event';
  end if;
  if exists (
    select 1 from public.event_registrations r
    where r.event_id = p_event_id and r.user_id = v_actor
      and r.status = 'registered'::public.registration_status
  ) then
    raise exception 'already registered individually for this event';
  end if;
  if exists (
    select 1 from public.event_crew_members m
    where m.event_id = p_event_id and m.user_id = v_actor and m.removed_at is null
  ) then
    raise exception 'already a member of a crew for this event';
  end if;

  if v_event.max_attendees is not null then
    v_active := public.event_active_participant_count(p_event_id);
    v_waitlisted := v_active >= v_event.max_attendees;
  end if;

  insert into public.event_crews (event_id, captain_id, name, status)
  values (
    p_event_id,
    v_actor,
    v_name,
    case when v_waitlisted
      then 'waitlisted'::public.registration_status
      else 'registered'::public.registration_status
    end
  )
  returning id into v_crew_id;

  insert into public.event_crew_members (crew_id, event_id, user_id, member_type)
  values (v_crew_id, p_event_id, v_actor, 'main'::public.event_crew_member_type);

  return v_crew_id;
end;
$function$;

-- Keep the captain RPC aligned: a waitlisted crew can only become registered
-- when the whole crew fits.
create or replace function public.set_event_crew_status(p_crew_id uuid, p_status public.registration_status)
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_actor uuid := auth.uid();
  v_event public.events%rowtype;
  v_crew public.event_crews%rowtype;
  v_role text;
  v_members integer;
  v_active integer;
begin
  if v_actor is null then raise exception 'authentication required'; end if;

  select event_id into v_crew.event_id from public.event_crews where id = p_crew_id;
  if not found then raise exception 'crew not found'; end if;
  select * into v_event from public.events where id = v_crew.event_id for update;
  select * into v_crew from public.event_crews where id = p_crew_id for update;
  if not found then raise exception 'crew not found'; end if;

  v_role := public.event_crew_manager_role(v_event.id);
  if v_role is null then
    if v_crew.captain_id <> v_actor then
      raise exception 'crew management permission required';
    end if;
    if v_event.registration_closes_at is null or clock_timestamp() >= v_event.registration_closes_at then
      raise exception 'registration has closed';
    end if;
    if v_event.status <> 'published'::public.content_status
       or v_event.review_status <> 'approved'::public.event_review_status then
      raise exception 'crew registration is not open for this event';
    end if;
  end if;

  if p_status = v_crew.status then return; end if;

  if p_status = 'registered'::public.registration_status then
    if exists (
      select 1
      from public.event_crew_members m
      join public.event_registrations r
        on r.event_id = m.event_id and r.user_id = m.user_id
      where m.crew_id = p_crew_id and m.removed_at is null
        and r.status = 'registered'::public.registration_status
    ) then
      raise exception 'a crew member is already registered individually for this event';
    end if;
    select count(*) into v_members from public.event_crew_members m
    where m.crew_id = p_crew_id and m.removed_at is null;
    if v_event.max_attendees is not null then
      v_active := public.event_active_participant_count(v_event.id) + v_members;
      if v_active > v_event.max_attendees then raise exception 'event is full'; end if;
    end if;
  end if;

  update public.event_crews set status = p_status where id = p_crew_id;

  if p_status <> 'registered'::public.registration_status then
    update public.event_crew_members
    set checked_in_at = null, checked_in_by = null
    where crew_id = p_crew_id and removed_at is null
      and (checked_in_at is not null or checked_in_by is not null);
  end if;
end;
$function$;

-- Promote the oldest waitlist entry that fits. Runs under the function owner so
-- a cancellation by one member can promote another member without granting the
-- cancelling account any write access to that row.
create or replace function public.promote_event_waitlist(p_event_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_event public.events%rowtype;
  v_active integer;
  v_user_id uuid;
  v_crew_id uuid;
  v_members integer;
  v_promoted integer := 0;
  v_guard integer := 0;
begin
  select * into v_event
  from public.events
  where id = p_event_id
  for update;

  if not found
     or v_event.status <> 'published'::public.content_status
     or v_event.review_status <> 'approved'::public.event_review_status
     or v_event.registration_closes_at is null
     or clock_timestamp() >= v_event.registration_closes_at
     or v_event.max_attendees is null then
    return 0;
  end if;

  if v_event.registration_format = 'solo'::public.event_registration_format then
    loop
      exit when v_guard >= 500;
      v_guard := v_guard + 1;

      select count(*) into v_active
      from public.event_registrations r
      where r.event_id = p_event_id
        and r.status = 'registered'::public.registration_status;

      exit when v_active >= v_event.max_attendees;

      v_user_id := null;
      select r.user_id into v_user_id
      from public.event_registrations r
      where r.event_id = p_event_id
        and r.status = 'waitlisted'::public.registration_status
      order by r.waitlisted_at nulls last, r.created_at
      limit 1
      for update skip locked;

      exit when v_user_id is null;

      update public.event_registrations
      set status = 'registered'::public.registration_status
      where event_id = p_event_id
        and user_id = v_user_id
        and status = 'waitlisted'::public.registration_status;

      exit when not found;
      v_promoted := v_promoted + 1;
    end loop;

    return v_promoted;
  end if;

  if v_event.registration_format = 'crew'::public.event_registration_format then
    for v_crew_id in
      select c.id
      from public.event_crews c
      where c.event_id = p_event_id
        and c.status = 'waitlisted'::public.registration_status
      order by c.waitlisted_at nulls last, c.created_at
      for update skip locked
    loop
      exit when v_guard >= 500;
      v_guard := v_guard + 1;

      select count(*) into v_active
      from public.event_registrations r
      where r.event_id = p_event_id
        and r.status = 'registered'::public.registration_status;

      select public.event_active_participant_count(p_event_id) into v_active;

      exit when v_active >= v_event.max_attendees;

      select count(*) into v_members
      from public.event_crew_members m
      where m.crew_id = v_crew_id and m.removed_at is null;

      continue when v_members = 0;

      if v_active + v_members <= v_event.max_attendees then
        update public.event_crews
        set status = 'registered'::public.registration_status
        where id = v_crew_id
          and status = 'waitlisted'::public.registration_status;

        if found then
          v_promoted := v_promoted + 1;
        end if;
      end if;
    end loop;

    return v_promoted;
  end if;

  return 0;
end;
$function$;

create or replace function public.promote_waitlist_after_registration_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  if old.status = 'registered'::public.registration_status
     and new.status <> 'registered'::public.registration_status then
    perform public.promote_event_waitlist(new.event_id);
  end if;
  return null;
end;
$function$;

drop trigger if exists event_registrations_promote_waitlist on public.event_registrations;
create trigger event_registrations_promote_waitlist
  after update of status on public.event_registrations
  for each row execute function public.promote_waitlist_after_registration_change();

create or replace function public.promote_waitlist_after_crew_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  if old.status = 'registered'::public.registration_status
     and new.status <> 'registered'::public.registration_status then
    perform public.promote_event_waitlist(new.event_id);
  end if;
  return null;
end;
$function$;

drop trigger if exists event_crews_promote_waitlist on public.event_crews;
create trigger event_crews_promote_waitlist
  after update of status on public.event_crews
  for each row execute function public.promote_waitlist_after_crew_change();

create or replace function public.promote_waitlist_after_member_removed()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  if old.removed_at is null and new.removed_at is not null then
    perform public.promote_event_waitlist(new.event_id);
  end if;
  return null;
end;
$function$;

drop trigger if exists event_crew_members_promote_waitlist on public.event_crew_members;
create trigger event_crew_members_promote_waitlist
  after update of removed_at on public.event_crew_members
  for each row execute function public.promote_waitlist_after_member_removed();

create or replace function public.promote_waitlist_after_capacity_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  if new.max_attendees is distinct from old.max_attendees then
    perform public.promote_event_waitlist(new.id);
  end if;
  return null;
end;
$function$;

drop trigger if exists events_promote_waitlist on public.events;
create trigger events_promote_waitlist
  after update of max_attendees on public.events
  for each row execute function public.promote_waitlist_after_capacity_change();

revoke all on function public.set_waitlist_timestamp() from public, anon, authenticated;
revoke all on function public.guard_event_registration_slot() from public, anon, authenticated;
revoke all on function public.guard_event_registration_status() from public, anon, authenticated;
revoke all on function public.guard_event_crew_member_limits() from public, anon, authenticated;
revoke all on function public.guard_event_crew_status() from public, anon, authenticated;
revoke all on function public.create_event_crew(uuid, text) from public, anon;
revoke all on function public.set_event_crew_status(uuid, public.registration_status) from public, anon;
revoke all on function public.promote_event_waitlist(uuid) from public, anon, authenticated;
revoke all on function public.promote_waitlist_after_registration_change() from public, anon, authenticated;
revoke all on function public.promote_waitlist_after_crew_change() from public, anon, authenticated;
revoke all on function public.promote_waitlist_after_member_removed() from public, anon, authenticated;
revoke all on function public.promote_waitlist_after_capacity_change() from public, anon, authenticated;

notify pgrst, 'reload schema';
