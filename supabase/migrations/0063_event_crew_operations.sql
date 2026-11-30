-- Phase 3 crew operations. All client writes go through these
-- security-definer RPCs. Triggers enforce the same invariants for direct
-- service-role writes and are the database backstop.
create or replace function public.event_crew_manager_role(p_event_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when auth.uid() is null then null
    when exists (select 1 from public.events e where e.id = p_event_id and e.created_by = auth.uid()) then 'organizer'
    when public.is_admin() then 'staff'
    when public.has_event_permission(p_event_id, 'manage_registrations') then 'helper'
    else null
  end;
$$;

create or replace function public.guard_event_crew_member_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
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

  if v_crew.status <> 'registered'::public.registration_status then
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
  if v_becomes_active and v_event.max_attendees is not null then
    v_active := public.event_active_participant_count(new.event_id);
    if v_active >= v_event.max_attendees then
      raise exception 'event is full';
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.guard_event_crew_member_checkin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_crew_status public.registration_status;
begin
  if tg_op = 'INSERT' then
    if new.checked_in_at is not null or new.checked_in_by is not null then
      raise exception 'check-in must be recorded by an event manager';
    end if;
    return new;
  end if;

  select c.status into v_crew_status
  from public.event_crews c
  where c.id = new.crew_id;

  if new.removed_at is not null
     or v_crew_status <> 'registered'::public.registration_status then
    new.checked_in_at := null;
    new.checked_in_by := null;
    return new;
  end if;

  if new.checked_in_at is not distinct from old.checked_in_at
     and new.checked_in_by is not distinct from old.checked_in_by then
    return new;
  end if;

  if not public.has_event_permission(new.event_id, 'manage_registrations') then
    raise exception 'registration management permission required';
  end if;

  if new.checked_in_at is not null then
    if old.checked_in_at is null then
      new.checked_in_at := clock_timestamp();
    end if;
    new.checked_in_by := auth.uid();
  else
    new.checked_in_by := null;
  end if;

  return new;
end;
$$;

create or replace function public.guard_event_crew_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.events%rowtype;
  v_members integer;
  v_active integer;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.status <> 'registered'::public.registration_status then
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
$$;

drop trigger if exists event_crew_members_guard_limits on public.event_crew_members;
create trigger event_crew_members_guard_limits
  before insert or update on public.event_crew_members
  for each row execute function public.guard_event_crew_member_limits();

drop trigger if exists event_crew_members_guard_checkin on public.event_crew_members;
create trigger event_crew_members_guard_checkin
  before insert or update on public.event_crew_members
  for each row execute function public.guard_event_crew_member_checkin();

drop trigger if exists event_crews_guard_status on public.event_crews;
create trigger event_crews_guard_status
  before update of status on public.event_crews
  for each row execute function public.guard_event_crew_status();

create or replace function public.create_event_crew(p_event_id uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_event public.events%rowtype;
  v_name text := btrim(coalesce(p_name, ''));
  v_crew_id uuid;
  v_active integer;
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
    if v_active >= v_event.max_attendees then
      raise exception 'event is full';
    end if;
  end if;

  insert into public.event_crews (event_id, captain_id, name)
  values (p_event_id, v_actor, v_name)
  returning id into v_crew_id;

  insert into public.event_crew_members (crew_id, event_id, user_id, member_type)
  values (v_crew_id, p_event_id, v_actor, 'main'::public.event_crew_member_type);

  return v_crew_id;
end;
$$;

create or replace function public.update_event_crew(p_crew_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_event public.events%rowtype;
  v_crew public.event_crews%rowtype;
  v_role text;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if char_length(v_name) < 1 or char_length(v_name) > 60 then
    raise exception 'crew name must be between 1 and 60 characters';
  end if;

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
  end if;

  if v_name = v_crew.name then return; end if;
  update public.event_crews set name = v_name where id = p_crew_id;
end;
$$;

create or replace function public.set_event_crew_status(p_crew_id uuid, p_status public.registration_status)
returns void
language plpgsql
security definer
set search_path = public
as $$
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

  -- Update the crew status first. Clearing attendance after a withdrawal then
  -- goes through the normal check-in guard without requiring manager rights.
  update public.event_crews set status = p_status where id = p_crew_id;

  if p_status <> 'registered'::public.registration_status then
    update public.event_crew_members
    set checked_in_at = null, checked_in_by = null
    where crew_id = p_crew_id and removed_at is null
      and (checked_in_at is not null or checked_in_by is not null);
  end if;
end;
$$;

create or replace function public.add_event_crew_member(
  p_crew_id uuid,
  p_user_id uuid,
  p_member_type public.event_crew_member_type
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_event public.events%rowtype;
  v_crew public.event_crews%rowtype;
  v_role text;
  v_existing public.event_crew_members%rowtype;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if p_user_id is null then raise exception 'member is required'; end if;
  if p_member_type is null
     or p_member_type not in ('main'::public.event_crew_member_type, 'substitute'::public.event_crew_member_type) then
    raise exception 'invalid crew member type';
  end if;

  select event_id into v_crew.event_id from public.event_crews where id = p_crew_id;
  if not found then raise exception 'crew not found'; end if;
  select * into v_event from public.events where id = v_crew.event_id for update;
  select * into v_crew from public.event_crews where id = p_crew_id for update;
  if not found then raise exception 'crew not found'; end if;

  v_role := public.event_crew_manager_role(v_event.id);
  if v_role is null then
    if v_crew.captain_id <> v_actor then raise exception 'crew management permission required'; end if;
    if v_event.registration_closes_at is null or clock_timestamp() >= v_event.registration_closes_at then
      raise exception 'registration has closed';
    end if;
    if v_event.status <> 'published'::public.content_status
       or v_event.review_status <> 'approved'::public.event_review_status then
      raise exception 'crew registration is not open for this event';
    end if;
  end if;

  if v_event.registration_format <> 'crew'::public.event_registration_format then
    raise exception 'this event does not use crew registration';
  end if;
  if v_crew.status <> 'registered'::public.registration_status then
    raise exception 'the crew is withdrawn';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_user_id and p.visibility in ('public'::public.profile_visibility, 'members'::public.profile_visibility)
  ) then
    raise exception 'member profile is not visible to signed-in members';
  end if;

  if exists (
    select 1 from public.event_registrations r
    where r.event_id = v_event.id and r.user_id = p_user_id
      and r.status = 'registered'::public.registration_status
  ) then
    raise exception 'this user is already registered individually for the event';
  end if;

  if exists (
    select 1 from public.event_crew_members m
    where m.event_id = v_event.id and m.user_id = p_user_id
      and m.removed_at is null and m.crew_id <> p_crew_id
  ) then
    raise exception 'this user is already a member of another crew';
  end if;

  select * into v_existing from public.event_crew_members
  where crew_id = p_crew_id and user_id = p_user_id
  for update;

  if found then
    if v_existing.removed_at is null then
      raise exception 'this user is already a member of the crew';
    end if;
    update public.event_crew_members
    set removed_at = null, member_type = p_member_type,
        checked_in_at = null, checked_in_by = null
    where crew_id = p_crew_id and user_id = p_user_id;
  else
    insert into public.event_crew_members (crew_id, event_id, user_id, member_type)
    values (p_crew_id, v_event.id, p_user_id, p_member_type);
  end if;
end;
$$;

create or replace function public.remove_event_crew_member(p_crew_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_event public.events%rowtype;
  v_crew public.event_crews%rowtype;
  v_role text;
begin
  if v_actor is null then raise exception 'authentication required'; end if;

  select event_id into v_crew.event_id from public.event_crews where id = p_crew_id;
  if not found then raise exception 'crew not found'; end if;
  select * into v_event from public.events where id = v_crew.event_id for update;
  select * into v_crew from public.event_crews where id = p_crew_id for update;
  if not found then raise exception 'crew not found'; end if;

  v_role := public.event_crew_manager_role(v_event.id);
  if v_role is null then
    if v_crew.captain_id <> v_actor then raise exception 'crew management permission required'; end if;
    if v_event.registration_closes_at is null or clock_timestamp() >= v_event.registration_closes_at then
      raise exception 'registration has closed';
    end if;
  end if;

  if p_user_id = v_crew.captain_id then
    raise exception 'the crew captain cannot be removed or demoted';
  end if;

  if not exists (
    select 1 from public.event_crew_members m
    where m.crew_id = p_crew_id and m.user_id = p_user_id and m.removed_at is null
  ) then
    raise exception 'crew member not found';
  end if;

  update public.event_crew_members
  set removed_at = clock_timestamp(), checked_in_at = null, checked_in_by = null
  where crew_id = p_crew_id and user_id = p_user_id and removed_at is null;
end;
$$;

create or replace function public.set_event_crew_member_type(
  p_crew_id uuid,
  p_user_id uuid,
  p_member_type public.event_crew_member_type
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_event public.events%rowtype;
  v_crew public.event_crews%rowtype;
  v_role text;
  v_current public.event_crew_member_type;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if p_member_type is null
     or p_member_type not in ('main'::public.event_crew_member_type, 'substitute'::public.event_crew_member_type) then
    raise exception 'invalid crew member type';
  end if;

  select event_id into v_crew.event_id from public.event_crews where id = p_crew_id;
  if not found then raise exception 'crew not found'; end if;
  select * into v_event from public.events where id = v_crew.event_id for update;
  select * into v_crew from public.event_crews where id = p_crew_id for update;
  if not found then raise exception 'crew not found'; end if;

  v_role := public.event_crew_manager_role(v_event.id);
  if v_role is null then
    if v_crew.captain_id <> v_actor then raise exception 'crew management permission required'; end if;
    if v_event.registration_closes_at is null or clock_timestamp() >= v_event.registration_closes_at then
      raise exception 'registration has closed';
    end if;
  end if;

  if p_user_id = v_crew.captain_id and p_member_type <> 'main'::public.event_crew_member_type then
    raise exception 'the crew captain cannot be removed or demoted';
  end if;
  if v_crew.status <> 'registered'::public.registration_status then
    raise exception 'the crew is withdrawn';
  end if;

  select member_type into v_current
  from public.event_crew_members
  where crew_id = p_crew_id and user_id = p_user_id and removed_at is null
  for update;
  if not found then raise exception 'crew member not found'; end if;
  if v_current = p_member_type then return; end if;

  update public.event_crew_members set member_type = p_member_type
  where crew_id = p_crew_id and user_id = p_user_id and removed_at is null;
end;
$$;

create or replace function public.set_event_crew_member_checkin(
  p_crew_id uuid,
  p_user_id uuid,
  p_checked_in boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_event_id uuid;
  v_status public.registration_status;
  v_checked timestamptz;
begin
  if v_actor is null then raise exception 'authentication required'; end if;

  select c.event_id, c.status into v_event_id, v_status
  from public.event_crews c where c.id = p_crew_id;
  if not found then raise exception 'crew not found'; end if;
  perform 1 from public.events where id = v_event_id for update;
  select c.status into v_status from public.event_crews c where c.id = p_crew_id for update;

  if not public.has_event_permission(v_event_id, 'manage_registrations') then
    raise exception 'registration management permission required';
  end if;
  if v_status <> 'registered'::public.registration_status then
    raise exception 'the crew is withdrawn';
  end if;

  select checked_in_at into v_checked
  from public.event_crew_members
  where crew_id = p_crew_id and user_id = p_user_id and removed_at is null
  for update;
  if not found then raise exception 'crew member not found'; end if;

  if p_checked_in and v_checked is not null then return; end if;
  if not p_checked_in and v_checked is null then return; end if;

  update public.event_crew_members
  set checked_in_at = case when p_checked_in then clock_timestamp() else null end,
      checked_in_by = case when p_checked_in then v_actor else null end
  where crew_id = p_crew_id and user_id = p_user_id and removed_at is null;
end;
$$;

create or replace function public.withdraw_my_crew_membership(p_crew_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_event public.events%rowtype;
  v_crew public.event_crews%rowtype;
begin
  if v_actor is null then raise exception 'authentication required'; end if;

  select event_id into v_crew.event_id from public.event_crews where id = p_crew_id;
  if not found then raise exception 'crew not found'; end if;
  select * into v_event from public.events where id = v_crew.event_id for update;
  select * into v_crew from public.event_crews where id = p_crew_id for update;
  if not found then raise exception 'crew not found'; end if;

  if v_crew.captain_id = v_actor then
    raise exception 'captains must withdraw the whole crew';
  end if;

  if not exists (
    select 1 from public.event_crew_members m
    where m.crew_id = p_crew_id and m.user_id = v_actor and m.removed_at is null
  ) then
    raise exception 'crew membership not found';
  end if;

  if v_event.registration_closes_at is null or clock_timestamp() >= v_event.registration_closes_at then
    raise exception 'registration has closed';
  end if;

  update public.event_crew_members
  set removed_at = clock_timestamp(), checked_in_at = null, checked_in_by = null
  where crew_id = p_crew_id and user_id = v_actor and removed_at is null;
end;
$$;

create or replace function public.get_event_crew_roster(p_event_id uuid)
returns table (
  crew_id uuid,
  event_id uuid,
  crew_name text,
  crew_status public.registration_status,
  captain_id uuid,
  captain_display_name text,
  captain_avatar_url text,
  member_user_id uuid,
  member_display_name text,
  member_avatar_url text,
  member_type public.event_crew_member_type,
  checked_in_at timestamptz,
  checked_in_by uuid,
  member_since timestamptz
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
    c.id,
    c.event_id,
    c.name,
    c.status,
    c.captain_id,
    case
      when cp.id = auth.uid() or cp.visibility in ('public'::public.profile_visibility, 'members'::public.profile_visibility)
        then coalesce(nullif(cp.display_name, ''), 'Pirate')
      else 'Crew member'
    end::text,
    case
      when cp.id = auth.uid() or cp.visibility in ('public'::public.profile_visibility, 'members'::public.profile_visibility)
        then cp.avatar_url
      else null
    end,
    m.user_id,
    case
      when p.id = auth.uid() or p.visibility in ('public'::public.profile_visibility, 'members'::public.profile_visibility)
        then coalesce(nullif(p.display_name, ''), 'Pirate')
      else 'Crew member'
    end::text,
    case
      when p.id = auth.uid() or p.visibility in ('public'::public.profile_visibility, 'members'::public.profile_visibility)
        then p.avatar_url
      else null
    end,
    m.member_type,
    m.checked_in_at,
    m.checked_in_by,
    m.created_at
  from public.event_crews c
  join public.event_crew_members m
    on m.crew_id = c.id and m.event_id = c.event_id
  join public.profiles p on p.id = m.user_id
  left join public.profiles cp on cp.id = c.captain_id
  where c.event_id = p_event_id
    and m.removed_at is null
  order by lower(c.name), c.id,
    (m.member_type = 'substitute'::public.event_crew_member_type),
    lower(coalesce(p.display_name, ''))
  limit 500;
end;
$$;

create or replace function public.get_my_event_crew(p_event_id uuid)
returns table (
  crew_id uuid,
  event_id uuid,
  crew_name text,
  crew_status public.registration_status,
  captain_id uuid,
  captain_display_name text,
  captain_avatar_url text,
  member_user_id uuid,
  member_display_name text,
  member_avatar_url text,
  member_type public.event_crew_member_type,
  checked_in_at timestamptz,
  checked_in_by uuid,
  member_since timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;

  return query
  select
    c.id,
    c.event_id,
    c.name,
    c.status,
    c.captain_id,
    case
      when cp.id = auth.uid() or cp.visibility in ('public'::public.profile_visibility, 'members'::public.profile_visibility)
        then coalesce(nullif(cp.display_name, ''), 'Pirate')
      else 'Crew member'
    end::text,
    case
      when cp.id = auth.uid() or cp.visibility in ('public'::public.profile_visibility, 'members'::public.profile_visibility)
        then cp.avatar_url
      else null
    end,
    m.user_id,
    case
      when p.id = auth.uid() or p.visibility in ('public'::public.profile_visibility, 'members'::public.profile_visibility)
        then coalesce(nullif(p.display_name, ''), 'Pirate')
      else 'Crew member'
    end::text,
    case
      when p.id = auth.uid() or p.visibility in ('public'::public.profile_visibility, 'members'::public.profile_visibility)
        then p.avatar_url
      else null
    end,
    m.member_type,
    m.checked_in_at,
    m.checked_in_by,
    m.created_at
  from public.event_crews c
  join public.event_crew_members m
    on m.crew_id = c.id and m.event_id = c.event_id
  join public.profiles p on p.id = m.user_id
  left join public.profiles cp on cp.id = c.captain_id
  where c.event_id = p_event_id
    and m.removed_at is null
    and (
      c.captain_id = auth.uid()
      or exists (
        select 1 from public.event_crew_members me
        where me.crew_id = c.id and me.user_id = auth.uid() and me.removed_at is null
      )
    )
  order by lower(c.name), c.id,
    (m.member_type = 'substitute'::public.event_crew_member_type),
    lower(coalesce(p.display_name, ''))
  limit 500;
end;
$$;

create or replace function public.get_event_participant_count(p_event_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.has_event_permission(p_event_id, 'manage_registrations') then
    raise exception 'registration management permission required';
  end if;
  return public.event_active_participant_count(p_event_id);
end;
$$;

create or replace function public.search_event_crew_candidates(p_event_id uuid, p_query text)
returns table (user_id uuid, display_name text, avatar_url text)
language plpgsql
stable
security definer
set search_path = public
as $$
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
  select p.id, coalesce(nullif(p.display_name, ''), 'Pirate')::text, p.avatar_url
  from public.profiles p
  where p.id <> v_actor
    and p.visibility in ('public'::public.profile_visibility, 'members'::public.profile_visibility)
    and position(lower(v_query) in lower(coalesce(p.display_name, ''))) > 0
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
$$;

revoke all on function public.event_crew_manager_role(uuid) from public;
revoke all on function public.event_crew_manager_role(uuid) from anon, authenticated;
revoke all on function public.guard_event_crew_member_limits() from public;
revoke all on function public.guard_event_crew_member_limits() from anon, authenticated;
revoke all on function public.guard_event_crew_member_checkin() from public;
revoke all on function public.guard_event_crew_member_checkin() from anon, authenticated;
revoke all on function public.guard_event_crew_status() from public;
revoke all on function public.guard_event_crew_status() from anon, authenticated;

revoke all on function public.create_event_crew(uuid, text) from public, anon;
revoke all on function public.update_event_crew(uuid, text) from public, anon;
revoke all on function public.set_event_crew_status(uuid, public.registration_status) from public, anon;
revoke all on function public.add_event_crew_member(uuid, uuid, public.event_crew_member_type) from public, anon;
revoke all on function public.remove_event_crew_member(uuid, uuid) from public, anon;
revoke all on function public.set_event_crew_member_type(uuid, uuid, public.event_crew_member_type) from public, anon;
revoke all on function public.set_event_crew_member_checkin(uuid, uuid, boolean) from public, anon;
revoke all on function public.withdraw_my_crew_membership(uuid) from public, anon;
revoke all on function public.get_event_crew_roster(uuid) from public, anon;
revoke all on function public.get_my_event_crew(uuid) from public, anon;
revoke all on function public.get_event_participant_count(uuid) from public, anon;
revoke all on function public.search_event_crew_candidates(uuid, text) from public, anon;

grant execute on function public.create_event_crew(uuid, text) to authenticated;
grant execute on function public.update_event_crew(uuid, text) to authenticated;
grant execute on function public.set_event_crew_status(uuid, public.registration_status) to authenticated;
grant execute on function public.add_event_crew_member(uuid, uuid, public.event_crew_member_type) to authenticated;
grant execute on function public.remove_event_crew_member(uuid, uuid) to authenticated;
grant execute on function public.set_event_crew_member_type(uuid, uuid, public.event_crew_member_type) to authenticated;
grant execute on function public.set_event_crew_member_checkin(uuid, uuid, boolean) to authenticated;
grant execute on function public.withdraw_my_crew_membership(uuid) to authenticated;
grant execute on function public.get_event_crew_roster(uuid) to authenticated;
grant execute on function public.get_my_event_crew(uuid) to authenticated;
grant execute on function public.get_event_participant_count(uuid) to authenticated;
grant execute on function public.search_event_crew_candidates(uuid, text) to authenticated;

notify pgrst, 'reload schema';