-- Public event mode is derived from registration_closes_at. Clearing the
-- deadline would silently switch an existing registration event to the RSVP
-- feature, so once registrations exist the deadline may move, but not vanish.
create or replace function public.guard_event_registration_mode()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.registration_closes_at is not null
     and new.registration_closes_at is null
     and exists (
       select 1
       from public.event_registrations
       where event_id = new.id
     )
  then
    raise exception 'registration mode cannot be disabled while registrations exist';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_event_registration_mode() from public;
revoke all on function public.guard_event_registration_mode() from anon, authenticated;

drop trigger if exists events_guard_registration_mode on public.events;
create trigger events_guard_registration_mode
  before update of registration_closes_at on public.events
  for each row execute function public.guard_event_registration_mode();

notify pgrst, 'reload schema';
