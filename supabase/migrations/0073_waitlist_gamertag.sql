-- Require a Sea of Thieves gamertag for waitlist registrations too.
-- Waitlisted pirates are still registered participants and may be promoted
-- automatically, so they must have a roster-ready gamertag from the start.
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
