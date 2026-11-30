-- Phase 1 simple event registration: solo rows, hard capacity, a database
-- deadline, and an append-only correction trail for organizers and staff.

create type public.registration_status as enum ('registered', 'cancelled');

alter table public.events
  add column registration_closes_at timestamptz;

create table public.event_registrations (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status public.registration_status not null default 'registered',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index event_registrations_user_idx
  on public.event_registrations (user_id, status);

create index event_registrations_active_event_idx
  on public.event_registrations (event_id)
  where status = 'registered';

alter table public.event_registrations enable row level security;

create policy "event_registrations_select_own_organizer_staff"
  on public.event_registrations
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or public.is_admin()
    or exists (
      select 1
      from public.events e
      where e.id = event_registrations.event_id
        and e.created_by = auth.uid()
    )
  );

create policy "event_registrations_insert_own"
  on public.event_registrations
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and status = 'registered'::public.registration_status
  );

create policy "event_registrations_update_own"
  on public.event_registrations
  for update
  to authenticated
  using (
    user_id = auth.uid()
  )
  with check (
    user_id = auth.uid()
  );

create policy "event_registrations_update_organizer"
  on public.event_registrations
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.events e
      where e.id = event_registrations.event_id
        and e.created_by = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.events e
      where e.id = event_registrations.event_id
        and e.created_by = auth.uid()
    )
  );

create policy "event_registrations_update_staff"
  on public.event_registrations
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- No DELETE policy: withdrawal is a status transition so the row survives
-- for history and a deadline cannot be bypassed by deleting it.
revoke all on public.event_registrations from public;
revoke all on public.event_registrations from anon, authenticated;
grant select, insert, update on public.event_registrations to authenticated;
grant all on public.event_registrations to service_role;

create trigger event_registrations_set_updated_at
  before update on public.event_registrations
  for each row execute function public.set_updated_at();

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

  -- The event row lock serializes the duplicate and capacity checks. Under
  -- the PostgREST default of READ COMMITTED, a waiting transaction sees the
  -- committed row before it counts the active registrations.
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

  -- A new row is always subject to the public cutoff, even when an organizer
  -- or staff member inserts it. The late window is only for reinstating an
  -- existing cancelled row: that is the organizer/staff correction path.
  v_allow_late_reinstatement := tg_op = 'UPDATE'
    and (v_is_organizer or v_is_staff);

  -- clock_timestamp(), not now(): a request that waited on the event lock
  -- must not slip past the cutoff using its transaction start time.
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

  if not v_is_organizer and not v_is_staff then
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

  -- Re-derive entitlement here rather than trusting a variable set by the
  -- BEFORE guard. This trigger is deliberately AFTER UPDATE so it only sees
  -- changes that actually committed within the statement.
  select e.created_by
  into v_created_by
  from public.events e
  where e.id = new.event_id;

  v_is_organizer := v_actor is not null and v_created_by = v_actor;

  if v_is_organizer then
    v_actor_role := 'organizer';
  elsif public.is_admin() then
    v_actor_role := 'staff';
  else
    return null;
  end if;

  -- Keep the row even if the acting account no longer has a profile.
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

-- Keep the event audit's tracked field list current without editing 0051.
-- registration_closes_at is operational, so it is not added to the review
-- guard's content comparison.
create or replace function public.audit_event_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_fields text[] := array[
    'title', 'slug', 'description', 'event_type', 'region', 'platform',
    'timezone', 'starts_at', 'ends_at', 'location', 'discord_event_url',
    'image_url', 'max_attendees', 'registration_closes_at', 'status',
    'review_status', 'is_enabled', 'is_featured', 'pin_request_status',
    'pin_requested_pin', 'pin_requested_by', 'pin_requested_at',
    'pin_reviewed_by', 'pin_reviewed_at'
  ];
  v_before jsonb;
  v_after jsonb;
begin
  -- Keep the audit row even when a deleted account no longer has a profile.
  if v_actor is not null and not exists (
    select 1 from public.profiles where id = v_actor
  ) then
    v_actor := null;
  end if;

  if tg_op = 'INSERT' then
    select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
      into v_after
      from jsonb_each(to_jsonb(new))
      where key = any(v_fields);

    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    )
    values (
      v_actor,
      'event_created',
      'event',
      new.id,
      new.id::text,
      jsonb_build_object(
        'source', 'trigger',
        'operation', tg_op,
        'review_status', new.review_status
      ),
      null,
      v_after
    );
    return null;
  end if;

  if tg_op = 'UPDATE' then
    select
      coalesce(
        jsonb_object_agg(key, old_value)
          filter (where old_value is distinct from new_value),
        '{}'::jsonb
      ),
      coalesce(
        jsonb_object_agg(key, new_value)
          filter (where old_value is distinct from new_value),
        '{}'::jsonb
      )
      into v_before, v_after
      from (
        select o.key, o.value as old_value, n.value as new_value
        from jsonb_each(to_jsonb(old)) as o
        join jsonb_each(to_jsonb(new)) as n on n.key = o.key
        where o.key = any(v_fields)
      ) as diff;

    if v_before = '{}'::jsonb then
      v_before := null;
      v_after := null;
    end if;

    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    )
    values (
      v_actor,
      'event_updated',
      'event',
      new.id,
      new.id::text,
      jsonb_build_object(
        'source', 'trigger',
        'operation', tg_op,
        'status', new.status,
        'review_status', new.review_status
      ),
      v_before,
      v_after
    );

    if old.pin_request_status is distinct from 'pending'
       and new.pin_request_status = 'pending' then
      insert into public.audit_log (
        actor_id, action, target_type, target_id, target_ref, metadata
      )
      values (
        v_actor,
        'event_pin_requested',
        'event',
        new.id,
        new.id::text,
        jsonb_build_object(
          'source', 'trigger',
          'operation', 'pin_requested',
          'requested_by', new.pin_requested_by,
          'requested_pin', new.pin_requested_pin
        )
      );
    elsif old.pin_request_status = 'pending'
          and new.pin_request_status = 'none' then
      insert into public.audit_log (
        actor_id, action, target_type, target_id, target_ref, metadata
      )
      values (
        v_actor,
        'event_pin_request_cancelled',
        'event',
        new.id,
        new.id::text,
        jsonb_build_object(
          'source', 'trigger',
          'operation', 'pin_request_cancelled',
          'requested_by', old.pin_requested_by,
          'requested_pin', old.pin_requested_pin
        )
      );
    end if;

    return null;
  end if;

  if tg_op = 'DELETE' then
    select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
      into v_before
      from jsonb_each(to_jsonb(old))
      where key = any(v_fields);

    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    )
    values (
      v_actor,
      'event_deleted',
      'event',
      old.id,
      old.id::text,
      jsonb_build_object(
        'source', 'trigger',
        'operation', tg_op,
        'created_by', old.created_by
      ),
      v_before,
      null
    );
    return null;
  end if;

  return null;
end;
$$;

drop trigger if exists event_registrations_guard_slot on public.event_registrations;
create trigger event_registrations_guard_slot
  before insert or update on public.event_registrations
  for each row execute function public.guard_event_registration_slot();

drop trigger if exists event_registrations_guard_status on public.event_registrations;
create trigger event_registrations_guard_status
  before update on public.event_registrations
  for each row execute function public.guard_event_registration_status();

drop trigger if exists event_registrations_audit_organizer on public.event_registrations;
create trigger event_registrations_audit_organizer
  after update on public.event_registrations
  for each row execute function public.audit_event_registration_organizer();

-- Supabase grants EXECUTE directly to client roles; these functions are
-- trigger-only, so remove both the PUBLIC default and the direct client grants.
revoke all on function public.guard_event_registration_slot() from public;
revoke all on function public.guard_event_registration_slot() from anon, authenticated;
revoke all on function public.guard_event_registration_status() from public;
revoke all on function public.guard_event_registration_status() from anon, authenticated;
revoke all on function public.audit_event_registration_organizer() from public;
revoke all on function public.audit_event_registration_organizer() from anon, authenticated;
revoke all on function public.audit_event_change() from public;
revoke all on function public.audit_event_change() from anon, authenticated;

notify pgrst, 'reload schema';
