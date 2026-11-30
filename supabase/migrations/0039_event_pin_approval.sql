-- Events can be pinned only by an owner. Everyone else may request a pin
-- and wait for owner approval; the request lives on the event row so approval
-- is one atomic update and there can only be one pending request per event.

alter table public.events
  add column if not exists pin_request_status text not null default 'none',
  add column if not exists pin_requested_pin boolean,
  add column if not exists pin_requested_by uuid references public.profiles (id) on delete set null,
  add column if not exists pin_requested_at timestamptz,
  add column if not exists pin_reviewed_by uuid references public.profiles (id) on delete set null,
  add column if not exists pin_reviewed_at timestamptz;

alter table public.events
  drop constraint if exists events_pin_request_status_check;
alter table public.events
  add constraint events_pin_request_status_check
  check (pin_request_status in ('none', 'pending', 'approved', 'rejected'));

create index if not exists events_pending_pin_idx
  on public.events (pin_requested_at)
  where pin_request_status = 'pending';

create or replace function public.guard_event_pin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Service-role and migration writes have no end-user identity. All public
  -- writes still pass through RLS before this trigger.
  if auth.uid() is null then
    return new;
  end if;

  if new.is_featured is distinct from old.is_featured
     and not public.is_owner_role() then
    raise exception 'only the site owner can pin or unpin events';
  end if;

  if not public.is_owner_role() then
    if new.pin_request_status is distinct from old.pin_request_status
       and new.pin_request_status not in ('none', 'pending') then
      raise exception 'only the site owner can approve or reject a pin request';
    end if;

    if (new.pin_reviewed_by is distinct from old.pin_reviewed_by)
       or (new.pin_reviewed_at is distinct from old.pin_reviewed_at) then
      raise exception 'only the site owner can review a pin request';
    end if;

    if new.pin_requested_by is distinct from old.pin_requested_by
       and new.pin_requested_by is distinct from auth.uid() then
      raise exception 'a pin request must be made for yourself';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists events_guard_pin on public.events;
create trigger events_guard_pin
  before update of
    is_featured,
    pin_request_status,
    pin_requested_pin,
    pin_requested_by,
    pin_requested_at,
    pin_reviewed_by,
    pin_reviewed_at
  on public.events
  for each row execute function public.guard_event_pin();

comment on column public.events.pin_request_status is
  'Owner approval state for a requested event pin. Only an owner may set approved/rejected.';
