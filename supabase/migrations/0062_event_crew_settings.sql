-- Phase 3 event configuration. Solo remains the default so existing events
-- and RSVP-only events keep their current behaviour.
do $$ begin
  create type public.event_registration_format as enum ('solo', 'crew');
exception when duplicate_object then null;
end $$;

alter table public.events
  add column if not exists registration_format public.event_registration_format not null default 'solo',
  add column if not exists crew_main_size integer,
  add column if not exists crew_substitutes_allowed boolean not null default false,
  add column if not exists crew_max_substitutes integer not null default 0;

do $$ begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'events'
      and column_name = 'crew_max_total_size'
  ) then
    alter table public.events
      add column crew_max_total_size integer generated always as (
        case
          when registration_format = 'crew'::public.event_registration_format
               and crew_main_size is not null
            then crew_main_size + case when crew_substitutes_allowed then crew_max_substitutes else 0 end
          else null
        end
      ) stored;
  end if;
end $$;

alter table public.events drop constraint if exists events_crew_settings_shape;
alter table public.events add constraint events_crew_settings_shape check (
  (
    registration_format = 'solo'::public.event_registration_format
    and crew_main_size is null
    and crew_substitutes_allowed = false
    and crew_max_substitutes = 0
  )
  or
  (
    registration_format = 'crew'::public.event_registration_format
    and registration_closes_at is not null
    and crew_main_size between 1 and 20
    and crew_max_substitutes between 0 and 19
    and (
      (crew_substitutes_allowed = true and crew_max_substitutes between 1 and 19)
      or (crew_substitutes_allowed = false and crew_max_substitutes = 0)
    )
    and crew_main_size + crew_max_substitutes <= 20
  )
);

alter table public.events drop constraint if exists events_crew_capacity_fits;
alter table public.events add constraint events_crew_capacity_fits check (
  registration_format <> 'crew'::public.event_registration_format
  or max_attendees is null
  or max_attendees >= crew_main_size + crew_max_substitutes
);

create or replace function public.event_active_participant_count(p_event_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select (
    (select count(*) from public.event_registrations r
      where r.event_id = p_event_id
        and r.status = 'registered'::public.registration_status)
    +
    (select count(*) from public.event_crew_members m
      join public.event_crews c on c.id = m.crew_id
      where c.event_id = p_event_id
        and c.status = 'registered'::public.registration_status
        and m.removed_at is null)
  )::integer;
$$;

create or replace function public.guard_event_crew_settings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max_main integer;
  v_max_subs integer;
  v_active integer;
begin
  if tg_op = 'INSERT' then
    return new;
  end if;

  if new.registration_format is distinct from old.registration_format
     and (
       exists (select 1 from public.event_registrations r where r.event_id = new.id)
       or exists (select 1 from public.event_crews c where c.event_id = new.id)
     ) then
    raise exception 'registration format cannot change while registrations exist';
  end if;

  if new.registration_format = 'crew'::public.event_registration_format then
    select coalesce(max(main_count), 0), coalesce(max(sub_count), 0)
      into v_max_main, v_max_subs
    from (
      select
        m.crew_id,
        count(*) filter (where m.member_type = 'main'::public.event_crew_member_type) as main_count,
        count(*) filter (where m.member_type = 'substitute'::public.event_crew_member_type) as sub_count
      from public.event_crew_members m
      join public.event_crews c on c.id = m.crew_id
      where c.event_id = new.id
        and m.removed_at is null
      group by m.crew_id
    ) counts;

    if new.crew_main_size is not null and new.crew_main_size < v_max_main then
      raise exception 'main crew size cannot be lower than an existing crew';
    end if;
    if new.crew_max_substitutes < v_max_subs then
      raise exception 'maximum substitutes cannot be lower than an existing crew';
    end if;
    if new.crew_substitutes_allowed = false and v_max_subs > 0 then
      raise exception 'substitutes cannot be disabled while crews have substitutes';
    end if;
  end if;

  if new.max_attendees is not null then
    v_active := public.event_active_participant_count(new.id);
    if v_active > new.max_attendees then
      raise exception 'event capacity cannot be lower than active participants';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists events_guard_crew_settings on public.events;
create trigger events_guard_crew_settings
  before update on public.events
  for each row execute function public.guard_event_crew_settings();

create or replace function public.guard_event_registration_mode()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.registration_closes_at is not null
     and new.registration_closes_at is null
     and (
       exists (select 1 from public.event_registrations r where r.event_id = new.id)
       or exists (select 1 from public.event_crews c where c.event_id = new.id)
     )
  then
    raise exception 'registration mode cannot be disabled while registrations exist';
  end if;

  return new;
end;
$$;

drop trigger if exists events_guard_registration_mode on public.events;
create trigger events_guard_registration_mode
  before update of registration_closes_at, registration_format on public.events
  for each row execute function public.guard_event_registration_mode();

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

  select * into v_event
  from public.events
  where id = new.event_id
  for update;

  if not found then
    raise exception 'event not found';
  end if;

  if v_event.registration_format = 'crew'::public.event_registration_format then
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
    and (v_is_organizer or v_is_staff or v_is_helper);

  if not v_allow_late_reinstatement
     and clock_timestamp() >= v_event.registration_closes_at then
    raise exception 'registration has closed';
  end if;

  if tg_op = 'INSERT' and exists (
    select 1 from public.event_registrations
    where event_id = new.event_id and user_id = new.user_id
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

  if v_event.max_attendees is not null then
    v_active := public.event_active_participant_count(new.event_id);
    if v_active >= v_event.max_attendees then
      raise exception 'event is full';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.event_active_participant_count(uuid) from public;
revoke all on function public.event_active_participant_count(uuid) from anon, authenticated;
revoke all on function public.guard_event_crew_settings() from public;
revoke all on function public.guard_event_crew_settings() from anon, authenticated;
revoke all on function public.guard_event_registration_mode() from public;
revoke all on function public.guard_event_registration_mode() from anon, authenticated;
revoke all on function public.guard_event_registration_slot() from public;
revoke all on function public.guard_event_registration_slot() from anon, authenticated;

notify pgrst, 'reload schema';
