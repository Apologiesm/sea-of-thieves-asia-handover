-- Phase 4A: public event rosters are published-only, approved-only, and
-- event-scoped, and expose only the safe roster contract.
begin;

create extension if not exists pgtap;
select plan(23);

insert into auth.users (id, email, raw_user_meta_data) values
  ('b6000000-0000-4000-8000-000000000001', 'roster-solo-public@example.test', '{"provider_id":"roster-solo-public","user_name":"Solo Public"}'),
  ('b6000000-0000-4000-8000-000000000002', 'roster-solo-private@example.test', '{"provider_id":"roster-solo-private","user_name":"Solo Private"}'),
  ('b6000000-0000-4000-8000-000000000003', 'roster-cancelled@example.test', '{"provider_id":"roster-cancelled","user_name":"Cancelled Pirate"}'),
  ('b6000000-0000-4000-8000-000000000004', 'roster-captain@example.test', '{"provider_id":"roster-captain","user_name":"Roster Captain"}'),
  ('b6000000-0000-4000-8000-000000000005', 'roster-member@example.test', '{"provider_id":"roster-member","user_name":"Roster Member"}'),
  ('b6000000-0000-4000-8000-000000000006', 'roster-pending@example.test', '{"provider_id":"roster-pending","user_name":"Pending Pirate"}'),
  ('b6000000-0000-4000-8000-000000000007', 'roster-rsvp@example.test', '{"provider_id":"roster-rsvp","user_name":"Rsvp Pirate"}'),
  ('b6000000-0000-4000-8000-000000000008', 'roster-other@example.test', '{"provider_id":"roster-other","user_name":"Other Event Pirate"}'),
  ('b6000000-0000-4000-8000-000000000009', 'roster-withdrawn@example.test', '{"provider_id":"roster-withdrawn","user_name":"Withdrawn Pirate"}');

update public.profiles
set display_name = case id
      when 'b6000000-0000-4000-8000-000000000001' then 'Solo Public'
      when 'b6000000-0000-4000-8000-000000000002' then 'Solo Private'
      when 'b6000000-0000-4000-8000-000000000003' then 'Cancelled Pirate'
      when 'b6000000-0000-4000-8000-000000000004' then 'Roster Captain'
      when 'b6000000-0000-4000-8000-000000000005' then 'Roster Member'
      when 'b6000000-0000-4000-8000-000000000006' then 'Pending Pirate'
      when 'b6000000-0000-4000-8000-000000000007' then 'Rsvp Pirate'
      when 'b6000000-0000-4000-8000-000000000008' then 'Other Event Pirate'
      else 'Withdrawn Pirate'
    end,
    sot_gamertag = 'PR ' || right(replace(id::text, '-', ''), 8),
    avatar_url = 'https://cdn.example.test/' || right(replace(id::text, '-', ''), 8) || '.png',
    avatar_roster_visible = id in (
      'b6000000-0000-4000-8000-000000000001',
      'b6000000-0000-4000-8000-000000000003',
      'b6000000-0000-4000-8000-000000000004',
      'b6000000-0000-4000-8000-000000000008'
    )
where id::text like 'b6000000-%';

insert into public.events (
  id, title, slug, created_by, starts_at, ends_at, registration_closes_at,
  registration_format, crew_main_size, crew_substitutes_allowed, crew_max_substitutes
) values
  ('f6000000-0000-4000-8000-000000000001', 'Public Solo Roster', 'public-solo-roster', 'b6000000-0000-4000-8000-000000000001',
   now() + interval '2 days', now() + interval '2 days 2 hours', now() + interval '1 day', 'solo', null, false, 0),
  ('f6000000-0000-4000-8000-000000000002', 'Public Crew Roster', 'public-crew-roster', 'b6000000-0000-4000-8000-000000000004',
   now() + interval '2 days', now() + interval '2 days 2 hours', now() + interval '1 day', 'crew', 4, true, 1),
  ('f6000000-0000-4000-8000-000000000003', 'Pending Public Roster', 'pending-public-roster', 'b6000000-0000-4000-8000-000000000006',
   now() + interval '2 days', now() + interval '2 days 2 hours', now() + interval '1 day', 'solo', null, false, 0),
  ('f6000000-0000-4000-8000-000000000004', 'Rsvp Public Roster', 'rsvp-public-roster', 'b6000000-0000-4000-8000-000000000007',
   now() + interval '2 days', now() + interval '2 days 2 hours', null, 'solo', null, false, 0),
  ('f6000000-0000-4000-8000-000000000005', 'Other Public Roster', 'other-public-roster', 'b6000000-0000-4000-8000-000000000008',
   now() + interval '2 days', now() + interval '2 days 2 hours', now() + interval '1 day', 'solo', null, false, 0);

set local request.jwt.claims = '{"role":"service_role"}';
update public.events
set review_status = 'approved', status = 'published'
where id in (
  'f6000000-0000-4000-8000-000000000001',
  'f6000000-0000-4000-8000-000000000002',
  'f6000000-0000-4000-8000-000000000003',
  'f6000000-0000-4000-8000-000000000005'
);

insert into public.event_registrations (event_id, user_id, status) values
  ('f6000000-0000-4000-8000-000000000001', 'b6000000-0000-4000-8000-000000000001', 'registered'),
  ('f6000000-0000-4000-8000-000000000001', 'b6000000-0000-4000-8000-000000000002', 'registered'),
  ('f6000000-0000-4000-8000-000000000001', 'b6000000-0000-4000-8000-000000000003', 'registered'),
  ('f6000000-0000-4000-8000-000000000003', 'b6000000-0000-4000-8000-000000000006', 'registered'),
  ('f6000000-0000-4000-8000-000000000005', 'b6000000-0000-4000-8000-000000000008', 'registered');

update public.events
set status = 'draft', review_status = 'pending'
where id = 'f6000000-0000-4000-8000-000000000003';

set local request.jwt.claims = '{"sub":"b6000000-0000-4000-8000-000000000001","role":"authenticated"}';
update public.event_registrations
set status = 'cancelled'
where event_id = 'f6000000-0000-4000-8000-000000000001'
  and user_id = 'b6000000-0000-4000-8000-000000000003';
set local request.jwt.claims = '{"role":"service_role"}';

insert into public.event_crews (id, event_id, captain_id, name, status) values
  ('c6000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000002', 'b6000000-0000-4000-8000-000000000004', 'Crimson Crew', 'registered'),
  ('c6000000-0000-4000-8000-000000000002', 'f6000000-0000-4000-8000-000000000002', 'b6000000-0000-4000-8000-000000000009', 'Withdrawn Crew', 'registered');

insert into public.event_crew_members (crew_id, event_id, user_id, member_type) values
  ('c6000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000002', 'b6000000-0000-4000-8000-000000000004', 'main'),
  ('c6000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000002', 'b6000000-0000-4000-8000-000000000005', 'substitute'),
  ('c6000000-0000-4000-8000-000000000002', 'f6000000-0000-4000-8000-000000000002', 'b6000000-0000-4000-8000-000000000009', 'main');

update public.event_crews
set status = 'cancelled'
where id = 'c6000000-0000-4000-8000-000000000002';
reset role;

select ok(
  to_regprocedure('public.get_public_event_roster(uuid)') is not null,
  'the public roster function exists'
);

select ok(
  has_function_privilege('anon', 'public.get_public_event_roster(uuid)', 'EXECUTE'),
  'anonymous visitors may use the public roster function'
);

select ok(
  position('user_id' in pg_get_function_result('public.get_public_event_roster(uuid)'::regprocedure)) = 0
  and position('email' in pg_get_function_result('public.get_public_event_roster(uuid)'::regprocedure)) = 0
  and position('discord' in pg_get_function_result('public.get_public_event_roster(uuid)'::regprocedure)) = 0
  and position('region' in pg_get_function_result('public.get_public_event_roster(uuid)'::regprocedure)) = 0
  and position('twitch' in pg_get_function_result('public.get_public_event_roster(uuid)'::regprocedure)) = 0,
  'the public roster signature contains no identifiers, contact, or private fields'
);

select is(
  (select count(*) from public.get_public_event_roster('f6000000-0000-4000-8000-000000000001')),
  2::bigint,
  'published solo rosters show only currently registered pirates'
);

select is(
  (select count(*) from public.get_public_event_roster('f6000000-0000-4000-8000-000000000001')
   where display_name = 'Cancelled Pirate'),
  0::bigint,
  'cancelled registrations are not in the public roster'
);

select is(
  (select avatar_url from public.get_public_event_roster('f6000000-0000-4000-8000-000000000001')
   where display_name = 'Solo Public'),
  'https://cdn.example.test/00000001.png',
  'an opted-in roster avatar is exposed'
);

select is(
  (select avatar_url from public.get_public_event_roster('f6000000-0000-4000-8000-000000000001')
   where display_name = 'Solo Private'),
  null::text,
  'an avatar stays hidden without explicit roster opt-in'
);

select is(
  (select sot_gamertag from public.get_public_event_roster('f6000000-0000-4000-8000-000000000001')
   where display_name = 'Solo Public'),
  'PR 00000001',
  'the public roster includes the player gamertag'
);

select is(
  (select count(*) from public.get_public_event_roster('f6000000-0000-4000-8000-000000000002')),
  2::bigint,
  'a published crew event exposes its registered crew members'
);

select is(
  (select crew_name from public.get_public_event_roster('f6000000-0000-4000-8000-000000000002')
   where display_name = 'Roster Captain'),
  'Crimson Crew',
  'crew members are grouped under the public crew name'
);

select is(
  (select crew_role from public.get_public_event_roster('f6000000-0000-4000-8000-000000000002')
   where display_name = 'Roster Captain'),
  'captain',
  'the captain role is exposed without a user identifier'
);

select is(
  (select crew_role from public.get_public_event_roster('f6000000-0000-4000-8000-000000000002')
   where display_name = 'Roster Member'),
  'substitute',
  'the main/substitute role is exposed without a user identifier'
);

select is(
  (select count(*) from public.get_public_event_roster('f6000000-0000-4000-8000-000000000002')
   where display_name = 'Withdrawn Pirate'),
  0::bigint,
  'a withdrawn crew is not exposed publicly'
);

select is(
  (select count(*) from public.get_public_event_roster('f6000000-0000-4000-8000-000000000003')),
  0::bigint,
  'an unapproved event has no public roster even when a player is registered'
);

select is(
  (select count(*) from public.get_public_event_roster('f6000000-0000-4000-8000-000000000004')),
  0::bigint,
  'an RSVP-only event has no registration roster'
);

select is(
  (select count(*) from public.get_public_event_roster('f6000000-0000-4000-8000-000000000005')),
  1::bigint,
  'each public roster is scoped to exactly its own event'
);

select is(
  (select count(*) from public.get_public_event_roster('f6000000-0000-4000-8000-000000000005')
   where display_name = 'Solo Public'),
  0::bigint,
  'a registration from another event is not disclosed'
);

select is(
  (select bool_and(registration_status = 'registered'::public.registration_status)
   from public.get_public_event_roster('f6000000-0000-4000-8000-000000000001')),
  true,
  'public roster status values are limited to current registrations'
);

set local role anon;
select is(
  (select count(*) from public.get_public_event_roster('f6000000-0000-4000-8000-000000000001')),
  2::bigint,
  'anonymous clients can read a published approved solo roster'
);
reset role;

select is(
  (select count(*) from public.get_public_event_roster('f6000000-0000-4000-8000-000000000002')),
  2::bigint,
  'anonymous-equivalent reads remain event scoped for crews'
);

update public.profiles
set avatar_roster_visible = false
where id = 'b6000000-0000-4000-8000-000000000001';

select is(
  (select avatar_url from public.get_public_event_roster('f6000000-0000-4000-8000-000000000001')
   where display_name = 'Solo Public'),
  null::text,
  'revoking avatar opt-in removes the avatar from the public roster immediately'
);

select is(
  (select count(*) from public.get_public_event_roster('f6000000-0000-4000-8000-000000000001')
   where display_name is null or sot_gamertag is null),
  0::bigint,
  'public roster rows always have a display name and gamertag'
);

select is(
  (select count(*) from public.get_public_event_roster('f6000000-0000-4000-8000-000000000001')
   where display_name = 'Solo Public' and sot_gamertag = 'PR 00000001'),
  1::bigint,
  'the roster returns the opted-in display identity only'
);

select * from finish();
rollback;
