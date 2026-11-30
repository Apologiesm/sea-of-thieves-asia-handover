-- Phase 3 crew registration: durable crew and roster tables. These are
-- deliberately separate from the dormant crew finder (crew_listings /
-- crew_applications) and from event_helpers.
do $$ begin
  create type public.event_crew_member_type as enum ('main', 'substitute');
exception when duplicate_object then null;
end $$;

create table if not exists public.event_crews (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  captain_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  status public.registration_status not null default 'registered',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint event_crews_name_check check (char_length(btrim(name)) between 1 and 60),
  constraint event_crews_id_event_key unique (id, event_id),
  constraint event_crews_event_captain_key unique (event_id, captain_id)
);

create table if not exists public.event_crew_members (
  crew_id uuid not null,
  event_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  member_type public.event_crew_member_type not null,
  removed_at timestamptz,
  checked_in_at timestamptz,
  checked_in_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (crew_id, user_id),
  constraint event_crew_members_crew_event_fkey
    foreign key (crew_id, event_id) references public.event_crews(id, event_id) on delete cascade,
  constraint event_crew_members_checkin_pair_check
    check (checked_in_by is null or checked_in_at is not null)
);

create index if not exists event_crews_event_status_idx
  on public.event_crews (event_id, status);
create index if not exists event_crew_members_user_idx
  on public.event_crew_members (user_id, event_id);
create index if not exists event_crew_members_active_idx
  on public.event_crew_members (event_id, member_type)
  where removed_at is null;
create unique index if not exists event_crew_members_one_active_crew_idx
  on public.event_crew_members (event_id, user_id)
  where removed_at is null;

create or replace function public.guard_event_crew_identity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id
       or new.event_id is distinct from old.event_id
       or new.captain_id is distinct from old.captain_id
       or new.created_at is distinct from old.created_at then
      raise exception 'crew identity cannot be changed';
    end if;
  end if;

  new.name := btrim(new.name);
  if char_length(new.name) < 1 or char_length(new.name) > 60 then
    raise exception 'crew name must be between 1 and 60 characters';
  end if;
  return new;
end;
$$;

create or replace function public.guard_event_crew_captain_membership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_crew_id uuid;
  v_captain_id uuid;
begin
  if tg_table_name = 'event_crews' then
    v_crew_id := new.id;
  elsif tg_op = 'DELETE' then
    v_crew_id := old.crew_id;
  else
    v_crew_id := new.crew_id;
  end if;

  select c.captain_id into v_captain_id
  from public.event_crews c
  where c.id = v_crew_id;

  -- A cascade that removes the crew itself has nothing left to validate.
  if not found then
    return null;
  end if;

  if not exists (
    select 1
    from public.event_crew_members m
    where m.crew_id = v_crew_id
      and m.user_id = v_captain_id
      and m.member_type = 'main'::public.event_crew_member_type
      and m.removed_at is null
  ) then
    raise exception 'the crew captain must be an active main member';
  end if;
  return null;
end;
$$;

drop trigger if exists event_crews_guard_identity on public.event_crews;
create trigger event_crews_guard_identity
  before insert or update on public.event_crews
  for each row execute function public.guard_event_crew_identity();

drop trigger if exists event_crews_set_updated_at on public.event_crews;
create trigger event_crews_set_updated_at
  before update on public.event_crews
  for each row execute function public.set_updated_at();

drop trigger if exists event_crew_members_set_updated_at on public.event_crew_members;
create trigger event_crew_members_set_updated_at
  before update on public.event_crew_members
  for each row execute function public.set_updated_at();

drop trigger if exists event_crews_captain_membership on public.event_crews;
create constraint trigger event_crews_captain_membership
  after insert or update on public.event_crews
  deferrable initially deferred
  for each row execute function public.guard_event_crew_captain_membership();

drop trigger if exists event_crew_members_captain_membership on public.event_crew_members;
create constraint trigger event_crew_members_captain_membership
  after insert or update or delete on public.event_crew_members
  deferrable initially deferred
  for each row execute function public.guard_event_crew_captain_membership();

alter table public.event_crews enable row level security;
alter table public.event_crew_members enable row level security;

drop policy if exists event_crews_select_captain on public.event_crews;
create policy event_crews_select_captain on public.event_crews
  for select to authenticated
  using (captain_id = auth.uid());

drop policy if exists event_crews_select_manager on public.event_crews;
create policy event_crews_select_manager on public.event_crews
  for select to authenticated
  using (public.has_event_permission(event_id, 'manage_registrations'));

drop policy if exists event_crew_members_select_self on public.event_crew_members;
create policy event_crew_members_select_self on public.event_crew_members
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists event_crew_members_select_captain on public.event_crew_members;
create policy event_crew_members_select_captain on public.event_crew_members
  for select to authenticated
  using (exists (
    select 1 from public.event_crews c
    where c.id = crew_id and c.captain_id = auth.uid()
  ));

drop policy if exists event_crew_members_select_manager on public.event_crew_members;
create policy event_crew_members_select_manager on public.event_crew_members
  for select to authenticated
  using (public.has_event_permission(event_id, 'manage_registrations'));

revoke all on table public.event_crews from anon, authenticated;
revoke all on table public.event_crew_members from anon, authenticated;
grant select on table public.event_crews to authenticated;
grant select on table public.event_crew_members to authenticated;
grant all on table public.event_crews to service_role;
grant all on table public.event_crew_members to service_role;

revoke all on function public.guard_event_crew_identity() from public;
revoke all on function public.guard_event_crew_captain_membership() from public;
revoke all on function public.guard_event_crew_identity() from anon, authenticated;
revoke all on function public.guard_event_crew_captain_membership() from anon, authenticated;

notify pgrst, 'reload schema';
