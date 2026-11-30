-- There can only be one homepage pin. Pin a new event and the previous pin
-- is cleared in the same transaction. This keeps owner and master-control
-- writes consistent without relying on two application requests.

create or replace function public.clear_other_event_pins()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_featured is true then
    update public.events
       set is_featured = false
     where is_featured = true
       and id <> new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists events_single_pin on public.events;
create trigger events_single_pin
  before insert or update of is_featured
  on public.events
  for each row execute function public.clear_other_event_pins();

-- Keep the strongest guarantee at the storage layer too.
with ranked as (
  select id
  from public.events
  where is_featured = true
  order by updated_at desc nulls last, created_at desc
  offset 1
)
update public.events
   set is_featured = false
 where id in (select id from ranked);

create unique index if not exists events_one_featured_idx
  on public.events (is_featured)
  where is_featured = true;
