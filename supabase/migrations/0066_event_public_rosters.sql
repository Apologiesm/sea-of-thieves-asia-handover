-- Phase 4A: safe, event-scoped public rosters.
--
-- Public event pages may show who is registered, but only for a published and
-- approved event that actually uses registration. The function output is the
-- complete public contract: display name, gamertag, opt-in avatar, registration
-- status, and crew name/role. No user UUIDs, contact details, private profile
-- fields, or social links are returned.

create or replace function public.get_public_event_roster(p_event_id uuid)
returns table (
  display_name text,
  sot_gamertag text,
  avatar_url text,
  registration_status public.registration_status,
  crew_name text,
  crew_role text
)
language sql
stable
security definer
set search_path = ''
as $$
  with eligible_event as (
    select e.id, e.registration_format
    from public.events e
    where e.id = p_event_id
      and e.is_enabled = true
      and e.status = 'published'::public.content_status
      and e.review_status = 'approved'::public.event_review_status
      and e.registration_closes_at is not null
  ),
  solo_entries as (
    select
      p.display_name,
      p.sot_gamertag,
      case when p.avatar_roster_visible then p.avatar_url else null end as avatar_url,
      r.status as registration_status,
      null::text as crew_name,
      null::text as crew_role
    from eligible_event e
    join public.event_registrations r on r.event_id = e.id
    join public.profiles p on p.id = r.user_id
    where e.registration_format = 'solo'::public.event_registration_format
      and r.status = 'registered'::public.registration_status
      and p.sot_gamertag is not null
  ),
  crew_entries as (
    select
      p.display_name,
      p.sot_gamertag,
      case when p.avatar_roster_visible then p.avatar_url else null end as avatar_url,
      c.status as registration_status,
      c.name as crew_name,
      case
        when m.user_id = c.captain_id then 'captain'
        else m.member_type::text
      end as crew_role
    from eligible_event e
    join public.event_crews c on c.event_id = e.id
    join public.event_crew_members m on m.crew_id = c.id and m.event_id = c.event_id
    join public.profiles p on p.id = m.user_id
    where e.registration_format = 'crew'::public.event_registration_format
      and c.status = 'registered'::public.registration_status
      and m.removed_at is null
      and p.sot_gamertag is not null
  )
  select
    entries.display_name,
    entries.sot_gamertag,
    entries.avatar_url,
    entries.registration_status,
    entries.crew_name,
    entries.crew_role
  from (
    select * from solo_entries
    union all
    select * from crew_entries
  ) as entries
  order by
    entries.crew_name nulls first,
    case entries.crew_role when 'captain' then 0 when 'main' then 1 when 'substitute' then 2 else 3 end,
    lower(entries.display_name),
    lower(entries.sot_gamertag)
  limit 500;
$$;

revoke all on function public.get_public_event_roster(uuid) from public;
grant execute on function public.get_public_event_roster(uuid) to anon, authenticated;
