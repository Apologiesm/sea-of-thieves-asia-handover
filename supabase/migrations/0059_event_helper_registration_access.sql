-- Phase 2: event-scoped registration managers and check-in. A helper with
-- manage_registrations may correct status and check in attendees only for its
-- assigned event; member self-service stays bound to the deadline.

alter table public.event_registrations
  add column checked_in_at timestamptz,
  add column checked_in_by uuid references public.profiles(id) on delete set null;

create index event_registrations_checked_in_idx
  on public.event_registrations (event_id, checked_in_at)
  where checked_in_at is not null;

create policy "event_registrations_select_helper_manager"
  on public.event_registrations
  for select
  to authenticated
  using (public.has_event_permission(event_id, 'manage_registrations'));

create policy "event_registrations_update_helper_manager"
  on public.event_registrations
  for update
  to authenticated
  using (public.has_event_permission(event_id, 'manage_registrations'))
  with check (public.has_event_permission(event_id, 'manage_registrations'));

create or replace function public.guard_event_registration_slot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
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

  if new.status <> 'registered'::public.registration_status then
    if tg_op = 'INSERT' then
      raise exception 'a new registration must be registered';
    end if;
    return new;
  end if;

  select *
  into v_event
  from public.events
  where id = new.event_id
  for update;

  if not found then
    raise exception 'event not found';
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

  -- A helper with the explicit registration permission may correct an
  -- existing row after the cutoff. A member may not, and a new row is always
  -- subject to the public cutoff.
  v_allow_late_reinstatement := tg_op = 'UPDATE'
    and (v_is_organizer or v_is_staff or v_is_helper);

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

  if v_event.max_attendees is not null then
    select count(*)
    into v_active
    from public.event_registrations
    where event_id = new.event_id
      and status = 'registered'::public.registration_status;

    if v_active >= v_event.max_attendees then
      raise exception 'event is full';
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.guard_event_registration_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_created_by uuid;
  v_closes_at timestamptz;
  v_is_organizer boolean;
  v_is_staff boolean;
  v_is_helper boolean;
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

  if not v_is_organizer and not v_is_staff and not v_is_helper then
    if old.user_id <> v_actor then
      raise exception 'registration does not belong to caller';
    end if;

    if v_closes_at is null or clock_timestamp() >= v_closes_at then
      raise exception 'registration changes are closed';
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.audit_event_registration_organizer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_created_by uuid;
  v_is_organizer boolean;
  v_actor_role text;
begin
  if old.status is not distinct from new.status then
    return null;
  end if;

  select e.created_by
  into v_created_by
  from public.events e
  where e.id = new.event_id;

  v_is_organizer := v_actor is not null and v_created_by = v_actor;

  if v_is_organizer then
    v_actor_role := 'organizer';
  elsif public.is_admin() then
    v_actor_role := 'staff';
  elsif public.has_event_permission(new.event_id, 'manage_registrations') then
    v_actor_role := 'helper';
  else
    return null;
  end if;

  if v_actor is not null and not exists (
    select 1 from public.profiles where id = v_actor
  ) then
    v_actor := null;
  end if;

  insert into public.audit_log (
    actor_id, action, target_type, target_id, target_ref, metadata, before, after
  )
  values (
    v_actor,
    'event_registration_status_corrected',
    'event_registration',
    null,
    new.event_id::text || ':' || new.user_id::text,
    jsonb_build_object(
      'source', 'trigger',
      'operation', tg_op,
      'event_id', new.event_id,
      'user_id', new.user_id,
      'previous_status', old.status,
      'new_status', new.status,
      'actor_role', v_actor_role
    ),
    jsonb_build_object('status', old.status),
    jsonb_build_object('status', new.status)
  );

  return null;
end;
$$;

create or replace function public.audit_event_registration_member()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_created_by uuid;
  v_is_organizer boolean;
  v_is_staff boolean;
  v_is_helper boolean;
  v_action text;
  v_before jsonb;
  v_after jsonb;
  v_previous_status public.registration_status;
begin
  if v_actor is null or new.user_id is distinct from v_actor then
    return null;
  end if;

  select e.created_by
  into v_created_by
  from public.events e
  where e.id = new.event_id;

  if not found then
    return null;
  end if;

  v_is_organizer := v_created_by = v_actor;
  v_is_staff := public.is_admin();
  v_is_helper := public.has_event_permission(new.event_id, 'manage_registrations');

  -- Organizer, Staff and helper corrections are owned by the organizer audit
  -- trigger. INSERT is never skipped: a manager's own registration is still a
  -- member registration and must have a creation row.
  if tg_op = 'UPDATE' and (v_is_organizer or v_is_staff or v_is_helper) then
    return null;
  end if;

  if tg_op = 'INSERT' then
    v_action := 'event_registration_created';
    v_before := null;
    v_after := jsonb_build_object('status', new.status);
    v_previous_status := null;
  elsif tg_op = 'UPDATE' then
    if new.status is not distinct from old.status then
      return null;
    end if;

    v_action := case new.status
      when 'cancelled'::public.registration_status then 'event_registration_withdrawn'
      else 'event_registration_reinstated'
    end;
    v_before := jsonb_build_object('status', old.status);
    v_after := jsonb_build_object('status', new.status);
    v_previous_status := old.status;
  else
    return null;
  end if;

  if v_actor is not null and not exists (
    select 1 from public.profiles where id = v_actor
  ) then
    v_actor := null;
  end if;

  insert into public.audit_log (
    actor_id, action, target_type, target_id, target_ref, metadata, before, after
  )
  values (
    v_actor,
    v_action,
    'event_registration',
    null,
    new.event_id::text || ':' || new.user_id::text,
    jsonb_build_object(
      'source', 'trigger',
      'operation', tg_op,
      'event_id', new.event_id,
      'user_id', new.user_id,
      'actor_role', case
        when v_is_organizer then 'organizer'
        when v_is_staff then 'staff'
        else 'member'
      end,
      'previous_status', v_previous_status,
      'new_status', new.status
    ),
    v_before,
    v_after
  );

  return null;
end;
$$;

create or replace function public.guard_event_registration_checkin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.checked_in_at is not null or new.checked_in_by is not null then
      raise exception 'check-in must be recorded by an event manager';
    end if;
    return new;
  end if;

  -- Cancelling or reinstating a registration clears attendance rather than
  -- leaving a checked-in cancelled row behind.
  if new.status <> 'registered'::public.registration_status then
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
      new.checked_in_at := now();
    end if;
    new.checked_in_by := auth.uid();
  else
    new.checked_in_by := null;
  end if;

  return new;
end;
$$;

create or replace function public.audit_event_registration_checkin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_created_by uuid;
  v_actor_role text;
  v_action text;
begin
  if old.checked_in_at is not distinct from new.checked_in_at
     and old.checked_in_by is not distinct from new.checked_in_by then
    return null;
  end if;

  select e.created_by
  into v_created_by
  from public.events e
  where e.id = new.event_id;

  v_actor_role := case
    when v_actor is not null and v_created_by = v_actor then 'organizer'
    when public.is_admin() then 'staff'
    when public.has_event_permission(new.event_id, 'manage_registrations') then 'helper'
    else 'member'
  end;

  v_action := case
    when new.checked_in_at is null then 'event_registration_checkin_cleared'
    else 'event_registration_checked_in'
  end;

  if v_actor is not null and not exists (
    select 1 from public.profiles where id = v_actor
  ) then
    v_actor := null;
  end if;

  insert into public.audit_log (
    actor_id, action, target_type, target_id, target_ref, metadata, before, after
  )
  values (
    v_actor,
    v_action,
    'event_registration',
    null,
    new.event_id::text || ':' || new.user_id::text,
    jsonb_build_object(
      'source', 'trigger',
      'operation', tg_op,
      'event_id', new.event_id,
      'user_id', new.user_id,
      'actor_role', v_actor_role
    ),
    jsonb_build_object('status', old.status, 'checked_in_at', old.checked_in_at, 'checked_in_by', old.checked_in_by),
    jsonb_build_object('status', new.status, 'checked_in_at', new.checked_in_at, 'checked_in_by', new.checked_in_by)
  );

  return null;
end;
$$;

create or replace function public.get_event_roster(p_event_id uuid)
returns table (
  user_id uuid,
  display_name text,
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

drop trigger if exists event_registrations_guard_checkin on public.event_registrations;
create trigger event_registrations_guard_checkin
  before insert or update on public.event_registrations
  for each row execute function public.guard_event_registration_checkin();

drop trigger if exists event_registrations_audit_checkin on public.event_registrations;
create trigger event_registrations_audit_checkin
  after update on public.event_registrations
  for each row execute function public.audit_event_registration_checkin();

revoke all on function public.guard_event_registration_checkin() from public;
revoke all on function public.audit_event_registration_checkin() from public;
revoke all on function public.get_event_roster(uuid) from public;
grant execute on function public.get_event_roster(uuid) to authenticated;

notify pgrst, 'reload schema';
