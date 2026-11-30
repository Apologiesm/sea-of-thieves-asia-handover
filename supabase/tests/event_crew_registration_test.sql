-- Phase 3 crew registration: limits, deadline, capacity, authorization,
-- roster safety, corrections, audit, and audit-failure rollback.
begin;

create extension if not exists pgtap;
select plan(82);

insert into auth.users (id, email, raw_user_meta_data) values
  ('c1000000-0000-4000-8000-000000000001', 'crew-organizer@example.test', '{"provider_id":"crew-organizer","user_name":"Crew Organizer"}'),
  ('c2000000-0000-4000-8000-000000000002', 'crew-captain@example.test', '{"provider_id":"crew-captain","user_name":"Crew Captain"}'),
  ('c3000000-0000-4000-8000-000000000003', 'crew-member@example.test', '{"provider_id":"crew-member","user_name":"Crew Member"}'),
  ('c4000000-0000-4000-8000-000000000004', 'crew-sub@example.test', '{"provider_id":"crew-sub","user_name":"Crew Sub"}'),
  ('c5000000-0000-4000-8000-000000000005', 'crew-other@example.test', '{"provider_id":"crew-other","user_name":"Crew Other"}'),
  ('c6000000-0000-4000-8000-000000000006', 'crew-helper@example.test', '{"provider_id":"crew-helper","user_name":"Crew Helper"}'),
  ('c7000000-0000-4000-8000-000000000007', 'crew-helper-two@example.test', '{"provider_id":"crew-helper-two","user_name":"Crew Helper Two"}'),
  ('c8000000-0000-4000-8000-000000000008', 'crew-staff@example.test', '{"provider_id":"crew-staff","user_name":"Crew Staff"}'),
  ('c9000000-0000-4000-8000-000000000009', 'crew-outsider@example.test', '{"provider_id":"crew-outsider","user_name":"Crew Outsider"}'),
  ('ca000000-0000-4000-8000-000000000010', 'crew-private@example.test', '{"provider_id":"crew-private","user_name":"Cand Private"}'),
  ('cb000000-0000-4000-8000-000000000011', 'crew-candidate-one@example.test', '{"provider_id":"crew-candidate-one","user_name":"Cand One"}'),
  ('cc000000-0000-4000-8000-000000000012', 'crew-candidate-two@example.test', '{"provider_id":"crew-candidate-two","user_name":"Cand Two"}'),
  ('cd000000-0000-4000-8000-000000000013', 'crew-audit-failure@example.test', '{"provider_id":"crew-audit-failure","user_name":"Crew Audit Failure"}');

insert into public.user_roles (user_id, role) values
  ('c8000000-0000-4000-8000-000000000008', 'admin');

update public.profiles set
  display_name = case id
    when 'c1000000-0000-4000-8000-000000000001' then 'Crew Organizer'
    when 'c2000000-0000-4000-8000-000000000002' then 'Crew Captain'
    when 'c3000000-0000-4000-8000-000000000003' then 'Crew Member'
    when 'c4000000-0000-4000-8000-000000000004' then 'Crew Sub'
    when 'c5000000-0000-4000-8000-000000000005' then 'Crew Other'
    when 'c6000000-0000-4000-8000-000000000006' then 'Crew Helper'
    when 'c7000000-0000-4000-8000-000000000007' then 'Crew Helper Two'
    when 'c8000000-0000-4000-8000-000000000008' then 'Crew Staff'
    when 'c9000000-0000-4000-8000-000000000009' then 'Crew Outsider'
    when 'ca000000-0000-4000-8000-000000000010' then 'Cand Private'
    when 'cb000000-0000-4000-8000-000000000011' then 'Cand One'
    when 'cc000000-0000-4000-8000-000000000012' then 'Cand Two'
    else 'Crew Audit Failure'
  end,
  visibility = case
    when id = 'ca000000-0000-4000-8000-000000000010' then 'private'::public.profile_visibility
    else 'public'::public.profile_visibility
  end
where id in (select id from auth.users where email like 'crew-%@example.test');

-- Phase 4A: every fixture participant has a valid gamertag.
update public.profiles
set sot_gamertag = 'CR ' || right(replace(id::text, '-', ''), 8)
where sot_gamertag is null;

insert into public.events (
  id, title, slug, created_by, starts_at, ends_at, registration_closes_at,
  registration_format, crew_main_size, crew_substitutes_allowed, crew_max_substitutes, max_attendees
) values
  ('d1000000-0000-4000-8000-000000000001', 'Crew Alpha', 'crew-alpha', 'c1000000-0000-4000-8000-000000000001',
   now() + interval '2 days', now() + interval '2 days 2 hours', now() + interval '1 day', 'crew', 4, true, 1, 5),
  ('d2000000-0000-4000-8000-000000000002', 'Crew No Subs', 'crew-no-subs', 'c1000000-0000-4000-8000-000000000001',
   now() + interval '2 days', now() + interval '2 days 2 hours', now() + interval '1 day', 'crew', 2, false, 0, 10),
  ('d3000000-0000-4000-8000-000000000003', 'Crew Capacity', 'crew-capacity', 'c1000000-0000-4000-8000-000000000001',
   now() + interval '2 days', now() + interval '2 days 2 hours', now() + interval '1 day', 'crew', 2, true, 1, 3),
  ('d4000000-0000-4000-8000-000000000004', 'Crew Solo', 'crew-solo', 'c1000000-0000-4000-8000-000000000001',
   now() + interval '2 days', now() + interval '2 days 2 hours', now() + interval '1 day', 'solo', null, false, 0, 10),
  ('d5000000-0000-4000-8000-000000000005', 'Crew Deadline', 'crew-deadline', 'c1000000-0000-4000-8000-000000000001',
   now() + interval '2 days', now() + interval '2 days 2 hours', now() + interval '1 day', 'crew', 4, true, 1, 5),
  ('d6000000-0000-4000-8000-000000000006', 'Crew Full', 'crew-full', 'c1000000-0000-4000-8000-000000000001',
   now() + interval '2 days', now() + interval '2 days 2 hours', now() + interval '1 day', 'crew', 2, true, 1, 3),
  ('d7000000-0000-4000-8000-000000000007', 'Crew Solo Two', 'crew-solo-two', 'c1000000-0000-4000-8000-000000000001',
   now() + interval '2 days', now() + interval '2 days 2 hours', now() + interval '1 day', 'solo', null, false, 0, 10),
  ('d8000000-0000-4000-8000-000000000008', 'Crew Other Event', 'crew-other-event', 'c1000000-0000-4000-8000-000000000001',
   now() + interval '2 days', now() + interval '2 days 2 hours', now() + interval '1 day', 'crew', 2, true, 1, 4),
  ('d9000000-0000-4000-8000-000000000009', 'Crew Search', 'crew-search', 'c1000000-0000-4000-8000-000000000001',
   now() + interval '2 days', now() + interval '2 days 2 hours', now() + interval '1 day', 'crew', 4, true, 1, 10);

set local role authenticated;
set local request.jwt.claims = '{"sub":"c8000000-0000-4000-8000-000000000008","role":"authenticated"}';
update public.events
set review_status = 'approved', status = 'published'
where id between 'd1000000-0000-4000-8000-000000000001' and 'd9000000-0000-4000-8000-000000000009';
reset role;

-- Organizer configuration is persisted and the derived total is generated by
-- the database, not by application arithmetic.
select is(
  (select crew_max_total_size from public.events where id = 'd1000000-0000-4000-8000-000000000001'),
  5,
  'organizer crew settings produce a maximum total crew size of five'
);
select is(
  (select crew_max_total_size from public.events where id = 'd4000000-0000-4000-8000-000000000004'),
  null::integer,
  'solo events keep crew limits empty'
);

-- Service fixture crews. These bypass the client RPCs so later assertions can
-- focus on one operation at a time.
set local request.jwt.claims = '{"role":"service_role"}';
insert into public.event_crews (id, event_id, captain_id, name) values
  ('a1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000002', 'Alpha Crew'),
  ('a2000000-0000-4000-8000-000000000002', 'd3000000-0000-4000-8000-000000000003', 'c5000000-0000-4000-8000-000000000005', 'Bravo Crew'),
  ('a3000000-0000-4000-8000-000000000003', 'd5000000-0000-4000-8000-000000000005', 'c2000000-0000-4000-8000-000000000002', 'Delta Crew'),
  ('a4000000-0000-4000-8000-000000000004', 'd6000000-0000-4000-8000-000000000006', 'c5000000-0000-4000-8000-000000000005', 'Full Crew'),
  ('a5000000-0000-4000-8000-000000000005', 'd8000000-0000-4000-8000-000000000008', 'c2000000-0000-4000-8000-000000000002', 'Other Crew'),
  ('a6000000-0000-4000-8000-000000000006', 'd2000000-0000-4000-8000-000000000002', 'c2000000-0000-4000-8000-000000000002', 'No Subs Crew');

insert into public.event_crew_members (crew_id, event_id, user_id, member_type) values
  ('a1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000002', 'main'),
  ('a1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'c3000000-0000-4000-8000-000000000003', 'main'),
  ('a1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'c4000000-0000-4000-8000-000000000004', 'substitute'),
  ('a2000000-0000-4000-8000-000000000002', 'd3000000-0000-4000-8000-000000000003', 'c5000000-0000-4000-8000-000000000005', 'main'),
  ('a2000000-0000-4000-8000-000000000002', 'd3000000-0000-4000-8000-000000000003', 'c9000000-0000-4000-8000-000000000009', 'main'),
  ('a3000000-0000-4000-8000-000000000003', 'd5000000-0000-4000-8000-000000000005', 'c2000000-0000-4000-8000-000000000002', 'main'),
  ('a3000000-0000-4000-8000-000000000003', 'd5000000-0000-4000-8000-000000000005', 'c3000000-0000-4000-8000-000000000003', 'main'),
  ('a4000000-0000-4000-8000-000000000004', 'd6000000-0000-4000-8000-000000000006', 'c5000000-0000-4000-8000-000000000005', 'main'),
  ('a4000000-0000-4000-8000-000000000004', 'd6000000-0000-4000-8000-000000000006', 'c3000000-0000-4000-8000-000000000003', 'main'),
  ('a5000000-0000-4000-8000-000000000005', 'd8000000-0000-4000-8000-000000000008', 'c2000000-0000-4000-8000-000000000002', 'main'),
  ('a5000000-0000-4000-8000-000000000005', 'd8000000-0000-4000-8000-000000000008', 'c4000000-0000-4000-8000-000000000004', 'main'),
  ('a6000000-0000-4000-8000-000000000006', 'd2000000-0000-4000-8000-000000000002', 'c2000000-0000-4000-8000-000000000002', 'main'),
  ('a6000000-0000-4000-8000-000000000006', 'd2000000-0000-4000-8000-000000000002', 'cb000000-0000-4000-8000-000000000011', 'main');

set local request.jwt.claims = '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}';
insert into public.event_helpers (event_id, user_id, permissions, status)
values ('d5000000-0000-4000-8000-000000000005', 'c6000000-0000-4000-8000-000000000006',
        array['manage_registrations']::public.event_helper_permission[], 'active');
reset role;

-- Captain self-withdrawal is blocked; a captain withdraws the whole crew.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c2000000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok(
  $$select public.remove_event_crew_member('a1000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000002')$$,
  'P0001', 'the crew captain cannot be removed or demoted',
  'a captain cannot remove themselves'
);
select throws_ok(
  $$select public.set_event_crew_member_type('a1000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000002', 'substitute')$$,
  'P0001', 'the crew captain cannot be removed or demoted',
  'a captain cannot demote themselves to substitute'
);
select throws_ok(
  $$select public.update_event_crew('a2000000-0000-4000-8000-000000000002', 'Stolen')$$,
  'P0001', 'crew management permission required',
  'a captain cannot manage another captain crew'
);
select throws_ok(
  $$select public.create_event_crew('d1000000-0000-4000-8000-000000000001', 'Alpha Two')$$,
  'P0001', 'you already have a crew for this event',
  'a captain can only register one crew per event'
);
reset role;

-- A second captain fills the remaining capacity on Alpha.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c5000000-0000-4000-8000-000000000005","role":"authenticated"}';
select lives_ok(
  $$select public.create_event_crew('d1000000-0000-4000-8000-000000000001', 'Bravo Alpha')$$,
  'a second captain can register a crew while capacity remains'
);
select throws_ok(
  $$select public.add_event_crew_member(
      (select id from public.event_crews where event_id = 'd1000000-0000-4000-8000-000000000001'
        and captain_id = 'c5000000-0000-4000-8000-000000000005'),
      'c3000000-0000-4000-8000-000000000003', 'main')$$,
  'P0001', 'this user is already a member of another crew',
  'a user cannot belong to two crews in the same event'
);
select lives_ok(
  $$select public.add_event_crew_member(
      (select id from public.event_crews where event_id = 'd1000000-0000-4000-8000-000000000001'
        and captain_id = 'c5000000-0000-4000-8000-000000000005'),
      'cb000000-0000-4000-8000-000000000011', 'main')$$,
  'a captain can add a visible member to the main crew'
);
select lives_ok(
  $$select public.add_event_crew_member('a4000000-0000-4000-8000-000000000004', 'ca000000-0000-4000-8000-000000000010', 'substitute')$$,
  'a captain can add a private legacy profile by its roster identity'
);
reset role;

select is(
  public.event_active_participant_count('d1000000-0000-4000-8000-000000000001'),
  5,
  'event capacity counts every main member and substitute in registered crews'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(
  public.get_event_participant_count('d1000000-0000-4000-8000-000000000001'),
  5,
  'the organizer participant count includes substitutes'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"cc000000-0000-4000-8000-000000000012","role":"authenticated"}';
-- Use a separate statement: the outer query's snapshot cannot see a row
-- inserted by the volatile function in the same statement.
select public.create_event_crew('d1000000-0000-4000-8000-000000000001', 'Too Many');
select is(
  (select c.status::text
   from public.event_crews c
   where c.event_id = 'd1000000-0000-4000-8000-000000000001'
     and c.captain_id = 'cc000000-0000-4000-8000-000000000012'),
  'waitlisted',
  'a new crew joins the waitlist when capacity is full'
);
reset role;

-- Crew-only and solo-only paths stay separate.
set local role authenticated;
set local request.jwt.claims = '{"sub":"cc000000-0000-4000-8000-000000000012","role":"authenticated"}';
select throws_ok(
  $$insert into public.event_registrations (event_id, user_id, status)
    values ('d1000000-0000-4000-8000-000000000001', 'cc000000-0000-4000-8000-000000000012', 'registered')$$,
  'P0001', 'this event uses crew registration',
  'an individual cannot register for a crew event'
);
select throws_ok(
  $$select public.create_event_crew('d4000000-0000-4000-8000-000000000004', 'Solo Crew')$$,
  'P0001', 'this event does not use crew registration',
  'a crew cannot be registered for a solo event'
);
reset role;

-- Main and substitute limits are enforced independently.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c2000000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok(
  $$select public.add_event_crew_member('a6000000-0000-4000-8000-000000000006', 'cc000000-0000-4000-8000-000000000012', 'main')$$,
  'P0001', 'main crew is full',
  'the main crew limit rejects an extra main member'
);
select throws_ok(
  $$select public.add_event_crew_member('a6000000-0000-4000-8000-000000000006', 'cc000000-0000-4000-8000-000000000012', 'substitute')$$,
  'P0001', 'substitutes are not allowed for this event',
  'a crew cannot add a substitute when the organizer disabled substitutes'
);
reset role;

-- Capacity blocks a substitute when the event is already full.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c6000000-0000-4000-8000-000000000006","role":"authenticated"}';
select lives_ok(
  $$select public.create_event_crew('d3000000-0000-4000-8000-000000000003', 'Capacity Crew')$$,
  'a captain fills the last event slot with a small crew'
);
select throws_ok(
  $$select public.add_event_crew_member(
      (select id from public.event_crews
       where event_id = 'd3000000-0000-4000-8000-000000000003'
         and captain_id = 'c6000000-0000-4000-8000-000000000006'),
      'cc000000-0000-4000-8000-000000000012', 'substitute')$$,
  'P0001', 'event is full',
  'a substitute counts against event capacity'
);
reset role;

-- A captain removes a member before the deadline so the audit trail can be
-- compared with a member's own withdrawal below.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c2000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok(
  $$select public.add_event_crew_member('a3000000-0000-4000-8000-000000000003', 'c4000000-0000-4000-8000-000000000004', 'substitute')$$,
  'a captain can add a temporary substitute before the deadline'
);
select lives_ok(
  $$select public.remove_event_crew_member('a3000000-0000-4000-8000-000000000003', 'c4000000-0000-4000-8000-000000000004')$$,
  'a captain can remove a crew member before the deadline'
);
reset role;

-- A crew member can withdraw themselves before the deadline; after the
-- deadline only a manager can correct the roster.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c3000000-0000-4000-8000-000000000003","role":"authenticated"}';
select lives_ok(
  $$select public.withdraw_my_crew_membership('a3000000-0000-4000-8000-000000000003')$$,
  'a crew member can withdraw themselves before the deadline'
);
select is(
  (select count(*) from public.event_crew_members
   where crew_id = 'a3000000-0000-4000-8000-000000000003'
     and user_id = 'c3000000-0000-4000-8000-000000000003' and removed_at is null),
  0::bigint,
  'self-withdrawal removes the member from the active roster'
);
reset role;

select is(
  (select actor_id from public.audit_log
   where action = 'event_crew_member_removed'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:c3000000-0000-4000-8000-000000000003'
     and metadata->>'self_withdrawal' = 'true'
   order by created_at desc limit 1),
  'c3000000-0000-4000-8000-000000000003'::uuid,
  'self-withdrawal audit records the member as the actor'
);
select is(
  (select (metadata->>'correction')::boolean from public.audit_log
   where action = 'event_crew_member_removed'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:c3000000-0000-4000-8000-000000000003'
     and metadata->>'self_withdrawal' = 'true'
   order by created_at desc limit 1),
  false,
  'self-withdrawal is not marked as a manager correction'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"c2000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok(
  $$select public.add_event_crew_member('a3000000-0000-4000-8000-000000000003', 'c3000000-0000-4000-8000-000000000003', 'main')$$,
  'a captain can re-add a member before the deadline'
);
reset role;

update public.events
set registration_closes_at = now() - interval '1 minute'
where id = 'd5000000-0000-4000-8000-000000000005';

set local role authenticated;
set local request.jwt.claims = '{"sub":"c2000000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok(
  $$select public.add_event_crew_member('a3000000-0000-4000-8000-000000000003', 'c7000000-0000-4000-8000-000000000007', 'main')$$,
  'P0001', 'registration has closed',
  'a captain cannot add members after the deadline'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"c6000000-0000-4000-8000-000000000006","role":"authenticated"}';
select lives_ok(
  $$select public.update_event_crew('a3000000-0000-4000-8000-000000000003', 'Delta Crew Renamed')$$,
  'the authorized registration helper can correct crew details after the deadline'
);
select lives_ok(
  $$select public.add_event_crew_member('a3000000-0000-4000-8000-000000000003', 'c7000000-0000-4000-8000-000000000007', 'main')$$,
  'the authorized helper can add a member after the deadline'
);
select lives_ok(
  $$select public.set_event_crew_member_type('a3000000-0000-4000-8000-000000000003', 'c7000000-0000-4000-8000-000000000007', 'substitute')$$,
  'the authorized helper can change main or substitute status'
);
set local request.jwt.claims = '{"sub":"c2000000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok(
  $$select public.set_event_crew_member_checkin('a3000000-0000-4000-8000-000000000003', 'c3000000-0000-4000-8000-000000000003', true)$$,
  'P0001', 'registration management permission required',
  'a captain cannot check in crew members'
);
set local request.jwt.claims = '{"sub":"c6000000-0000-4000-8000-000000000006","role":"authenticated"}';
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"c6000000-0000-4000-8000-000000000006","role":"authenticated"}';
select lives_ok(
  $$select public.set_event_crew_member_checkin('a3000000-0000-4000-8000-000000000003', 'c3000000-0000-4000-8000-000000000003', true)$$,
  'the authorized helper can check in a crew member'
);
select isnt(
  (select checked_in_at from public.event_crew_members
   where crew_id = 'a3000000-0000-4000-8000-000000000003'
     and user_id = 'c3000000-0000-4000-8000-000000000003'),
  null::timestamptz,
  'check-in records a timestamp'
);
select lives_ok(
  $$select public.set_event_crew_member_checkin('a3000000-0000-4000-8000-000000000003', 'c3000000-0000-4000-8000-000000000003', false)$$,
  'the authorized helper can clear a check-in'
);
select throws_ok(
  $$select public.get_event_crew_roster('d1000000-0000-4000-8000-000000000001')$$,
  'P0001', 'registration management permission required',
  'a helper cannot read another event crew roster'
);
select throws_ok(
  $$select public.set_event_crew_member_checkin('a1000000-0000-4000-8000-000000000001', 'c3000000-0000-4000-8000-000000000003', true)$$,
  'P0001', 'registration management permission required',
  'a helper cannot check in members of another event'
);
reset role;

-- Staff can correct any event without being assigned as a helper.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c8000000-0000-4000-8000-000000000008","role":"authenticated"}';
select lives_ok(
  $$select public.add_event_crew_member('a3000000-0000-4000-8000-000000000003', 'cc000000-0000-4000-8000-000000000012', 'main')$$,
  'Staff can correct a crew roster after the deadline'
);
reset role;

-- Manager removal and self-withdrawal after the deadline.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c6000000-0000-4000-8000-000000000006","role":"authenticated"}';
select lives_ok(
  $$select public.remove_event_crew_member('a3000000-0000-4000-8000-000000000003', 'c7000000-0000-4000-8000-000000000007')$$,
  'the authorized helper can remove a member after the deadline'
);
select lives_ok(
  $$select public.add_event_crew_member('a3000000-0000-4000-8000-000000000003', 'c7000000-0000-4000-8000-000000000007', 'substitute')$$,
  'the authorized helper can re-add a withdrawn member'
);
select lives_ok(
  $$select public.set_event_crew_status('a3000000-0000-4000-8000-000000000003', 'cancelled')$$,
  'the authorized helper can withdraw the whole crew'
);
select lives_ok(
  $$select public.set_event_crew_status('a3000000-0000-4000-8000-000000000003', 'registered')$$,
  'the authorized helper can reinstate the whole crew'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"c7000000-0000-4000-8000-000000000007","role":"authenticated"}';
select throws_ok(
  $$select public.withdraw_my_crew_membership('a3000000-0000-4000-8000-000000000003')$$,
  'P0001', 'registration has closed',
  'a member cannot withdraw themselves after the deadline'
);
reset role;

-- The database rejects settings changes that would invalidate live data.
select throws_ok(
  $$update public.events set registration_format = 'solo'
    where id = 'd1000000-0000-4000-8000-000000000001'$$,
  'P0001', 'registration format cannot change while registrations exist',
  'an event with crews cannot switch to solo registration'
);
select throws_ok(
  $$update public.events set max_attendees = 4
    where id = 'd1000000-0000-4000-8000-000000000001'$$,
  'P0001', 'event capacity cannot be lower than active participants',
  'event capacity cannot drop below active participants including substitutes'
);

-- RLS only exposes crews to their captain or a manager.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c9000000-0000-4000-8000-000000000009","role":"authenticated"}';
select is(
  (select count(*) from public.event_crews
   where event_id = 'd1000000-0000-4000-8000-000000000001'),
  0::bigint,
  'an unrelated member cannot read event crews'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"c2000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is(
  (select count(*) from public.event_crews
   where event_id = 'd1000000-0000-4000-8000-000000000001'),
  1::bigint,
  'a captain only reads the crew they captain'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(
  (select count(*) from public.event_crews
   where event_id = 'd1000000-0000-4000-8000-000000000001'),
  3::bigint,
  'the organizer reads every crew in the assigned event'
);
reset role;

-- Candidate search is authenticated, visibility-filtered, and minimal.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c2000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok(
  $$select public.create_event_crew('d9000000-0000-4000-8000-000000000009', 'Search Crew')$$,
  'a captain can create a crew for candidate search'
);
select is(
  (select count(*) from public.search_event_crew_candidates('d9000000-0000-4000-8000-000000000009', 'cand')),
  3::bigint,
  'candidate search returns matching profiles with a gamertag'
);
select ok(
  (select count(*) from public.search_event_crew_candidates('d9000000-0000-4000-8000-000000000009', '')) >= 3,
  'an empty candidate query browses available Pirates'
);
select is(
  (select array_agg(distinct k order by k)
   from public.search_event_crew_candidates('d9000000-0000-4000-8000-000000000009', 'cand') c,
        lateral jsonb_object_keys(to_jsonb(c)) k),
  array['avatar_url', 'display_name', 'sot_gamertag', 'user_id'],
  'candidate search exposes only display name, gamertag, avatar, and user id'
);
select is(
  (select count(*) from public.search_event_crew_candidates('d9000000-0000-4000-8000-000000000009', 'cand')
   where user_id = 'ca000000-0000-4000-8000-000000000010'),
  1::bigint,
  'candidate search ignores the retired visibility flag'
);
select lives_ok(
  $$select public.add_event_crew_member(
      (select id from public.event_crews where event_id = 'd9000000-0000-4000-8000-000000000009'),
      'cb000000-0000-4000-8000-000000000011', 'main')$$,
  'the captain can add a search result directly'
);
select is(
  (select count(*) from public.search_event_crew_candidates('d9000000-0000-4000-8000-000000000009', 'cand')),
  2::bigint,
  'candidate search excludes users already in the event'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"c9000000-0000-4000-8000-000000000009","role":"authenticated"}';
select throws_ok(
  $$select public.search_event_crew_candidates('d9000000-0000-4000-8000-000000000009', 'cand')$$,
  'P0001', 'crew management permission required',
  'a non-captain cannot search for crew members'
);
reset role;

set local role anon;
select throws_ok(
  $$select public.search_event_crew_candidates('d9000000-0000-4000-8000-000000000009', 'cand')$$,
  '42501', 'permission denied for function search_event_crew_candidates',
  'anonymous visitors cannot search for crew members'
);
reset role;

-- The roster returned to a member is complete but never contains email or
-- Discord identifiers.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c3000000-0000-4000-8000-000000000003","role":"authenticated"}';
select is(
  (select count(*) from public.get_my_event_crew('d5000000-0000-4000-8000-000000000005')),
  4::bigint,
  'a crew member sees every active member of their own crew'
);
reset role;

-- Audit: every required event type is recorded with actor role and a
-- correction marker, and before/after for manager corrections.
select is(
  (select count(*) from public.audit_log
   where action = 'event_crew_registered'
     and target_id = (select id from public.event_crews
       where event_id = 'd3000000-0000-4000-8000-000000000003'
         and captain_id = 'c6000000-0000-4000-8000-000000000006')),
  1::bigint,
  'crew creation is audited'
);
select is(
  (select metadata->>'actor_role' from public.audit_log
   where action = 'event_crew_member_added'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:c7000000-0000-4000-8000-000000000007'
   order by created_at desc limit 1),
  'helper',
  'a manager correction records the helper role'
);
select is(
  (select actor_id from public.audit_log
   where action = 'event_crew_member_added'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:c7000000-0000-4000-8000-000000000007'
   order by created_at desc limit 1),
  'c6000000-0000-4000-8000-000000000006'::uuid,
  'a manager correction audit records the helper as the actor'
);
select is(
  (select (metadata->>'correction')::boolean from public.audit_log
   where action = 'event_crew_member_added'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:c7000000-0000-4000-8000-000000000007'
   order by created_at desc limit 1),
  true,
  'a manager correction is marked as a correction'
);
select is(
  (select before->>'name' from public.audit_log
   where action = 'event_crew_updated'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003'
   order by created_at desc limit 1),
  'Delta Crew',
  'a crew rename audit keeps the structured before state'
);
select is(
  (select after->>'name' from public.audit_log
   where action = 'event_crew_updated'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003'
   order by created_at desc limit 1),
  'Delta Crew Renamed',
  'a crew rename audit keeps the structured after state'
);
select is(
  (select count(*) from public.audit_log
   where action = 'event_crew_member_type_changed'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:c7000000-0000-4000-8000-000000000007'),
  1::bigint,
  'main to substitute changes are audited'
);
select is(
  (select count(*) from public.audit_log
   where action = 'event_crew_member_checked_in'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:c3000000-0000-4000-8000-000000000003'
     and metadata->>'actor_role' = 'helper'),
  1::bigint,
  'crew check-in is audited with the helper role'
);
select is(
  (select count(*) from public.audit_log
   where action = 'event_crew_member_checkin_cleared'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:c3000000-0000-4000-8000-000000000003'),
  1::bigint,
  'clearing a crew check-in is audited'
);
select is(
  (select count(*) from public.audit_log
   where action = 'event_crew_withdrawn'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003'),
  1::bigint,
  'crew withdrawal is audited'
);
select is(
  (select count(*) from public.audit_log
   where action = 'event_crew_reinstated'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003'),
  1::bigint,
  'crew reinstatement is audited'
);
select is(
  (select metadata->>'actor_role' from public.audit_log
   where action = 'event_crew_member_removed'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:c3000000-0000-4000-8000-000000000003'
     and metadata->>'self_withdrawal' = 'true'
   limit 1),
  'member',
  'self-withdrawal is audited as a member action, not a manager correction'
);
select is(
  (select actor_id from public.audit_log
   where action = 'event_crew_member_removed'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:c4000000-0000-4000-8000-000000000004'
   order by created_at desc limit 1),
  'c2000000-0000-4000-8000-000000000002'::uuid,
  'captain removal audit records the captain as the actor'
);
select is(
  (select metadata->>'actor_role' from public.audit_log
   where action = 'event_crew_member_removed'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:c4000000-0000-4000-8000-000000000004'
   order by created_at desc limit 1),
  'captain',
  'captain removal is audited with the captain role'
);
select is(
  (select (metadata->>'correction')::boolean from public.audit_log
   where action = 'event_crew_member_removed'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:c4000000-0000-4000-8000-000000000004'
   order by created_at desc limit 1),
  false,
  'captain removal is not marked as a manager correction'
);
select is(
  (select (metadata->>'self_withdrawal')::boolean from public.audit_log
   where action = 'event_crew_member_removed'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:c4000000-0000-4000-8000-000000000004'
   order by created_at desc limit 1),
  false,
  'captain removal is not marked as a self-withdrawal'
);
select is(
  (select metadata->>'actor_role' from public.audit_log
   where action = 'event_crew_member_added'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:cc000000-0000-4000-8000-000000000012'
   order by created_at desc limit 1),
  'staff',
  'Staff correction records the staff role'
);
select is(
  (select (metadata->>'correction')::boolean from public.audit_log
   where action = 'event_crew_member_added'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:cc000000-0000-4000-8000-000000000012'
   order by created_at desc limit 1),
  true,
  'Staff correction is marked as a correction'
);
select is(
  (select count(*) from public.audit_log
   where action like 'event_crew%'
     and (metadata::text like '%@%' or coalesce(before::text, '') like '%@%'
          or coalesce(after::text, '') like '%@%')),
  0::bigint,
  'crew audit payloads never contain email addresses'
);
select is(
  (select count(*) from public.audit_log
   where action like 'event_crew%'
     and (metadata::text ilike '%discord%' or coalesce(before::text, '') ilike '%discord%'
          or coalesce(after::text, '') ilike '%discord%')),
  0::bigint,
  'crew audit payloads never contain Discord identifiers'
);

-- A failed audit write must roll back the crew mutation.
create or replace function public.test_fail_crew_audit()
returns trigger
language plpgsql
as $$
begin
  if new.action = 'event_crew_member_added'
     and new.target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:cd000000-0000-4000-8000-000000000013' then
    raise exception 'simulated crew audit failure';
  end if;
  return new;
end;
$$;
create trigger zz_test_fail_crew_audit
  before insert on public.audit_log
  for each row execute function public.test_fail_crew_audit();

set local role authenticated;
set local request.jwt.claims = '{"sub":"c6000000-0000-4000-8000-000000000006","role":"authenticated"}';
select throws_ok(
  $$select public.add_event_crew_member('a3000000-0000-4000-8000-000000000003', 'cd000000-0000-4000-8000-000000000013', 'main')$$,
  'P0001', 'simulated crew audit failure',
  'a failed crew audit aborts the member addition'
);
reset role;
select is(
  (select count(*) from public.event_crew_members
   where crew_id = 'a3000000-0000-4000-8000-000000000003'
     and user_id = 'cd000000-0000-4000-8000-000000000013' and removed_at is null),
  0::bigint,
  'the failed crew audit leaves no active member'
);
select is(
  (select count(*) from public.audit_log
   where action = 'event_crew_member_added'
     and target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:cd000000-0000-4000-8000-000000000013'),
  0::bigint,
  'no member-added audit row survives a failed audit write'
);
drop trigger zz_test_fail_crew_audit on public.audit_log;
drop function public.test_fail_crew_audit();

create or replace function public.test_fail_crew_checkin_audit()
returns trigger
language plpgsql
as $$
begin
  if new.action = 'event_crew_member_checked_in'
     and new.target_ref = 'd5000000-0000-4000-8000-000000000005:a3000000-0000-4000-8000-000000000003:c3000000-0000-4000-8000-000000000003' then
    raise exception 'simulated crew check-in audit failure';
  end if;
  return new;
end;
$$;
create trigger zz_test_fail_crew_checkin_audit
  before insert on public.audit_log
  for each row execute function public.test_fail_crew_checkin_audit();

set local role authenticated;
set local request.jwt.claims = '{"sub":"c6000000-0000-4000-8000-000000000006","role":"authenticated"}';
select throws_ok(
  $$select public.set_event_crew_member_checkin('a3000000-0000-4000-8000-000000000003', 'c3000000-0000-4000-8000-000000000003', true)$$,
  'P0001', 'simulated crew check-in audit failure',
  'a failed check-in audit aborts the check-in'
);
reset role;
select is(
  (select checked_in_at from public.event_crew_members
   where crew_id = 'a3000000-0000-4000-8000-000000000003'
     and user_id = 'c3000000-0000-4000-8000-000000000003'),
  null::timestamptz,
  'the failed check-in audit leaves the member unchecked'
);
drop trigger zz_test_fail_crew_checkin_audit on public.audit_log;
drop function public.test_fail_crew_checkin_audit();

select * from finish();
rollback;
