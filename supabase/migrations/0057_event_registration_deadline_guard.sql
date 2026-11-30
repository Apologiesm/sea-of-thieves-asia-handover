-- A registration window is a pre-event commitment, not a live roster. An
-- event may close registration at its start time, but never after it. This is
-- the database backstop for the same rule in eventSchema.

create or replace function public.guard_event_registration_deadline()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.registration_closes_at is not null
     and new.starts_at is not null
     and new.registration_closes_at > new.starts_at then
    raise exception 'registration cannot close after the event starts';
  end if;

  return new;
end;
$$;

drop trigger if exists events_guard_registration_deadline on public.events;
create trigger events_guard_registration_deadline
  before insert or update of registration_closes_at, starts_at on public.events
  for each row execute function public.guard_event_registration_deadline();

revoke all on function public.guard_event_registration_deadline() from public;
revoke all on function public.guard_event_registration_deadline() from anon, authenticated;

notify pgrst, 'reload schema';
