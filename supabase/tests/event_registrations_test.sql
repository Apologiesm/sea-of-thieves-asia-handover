-- Phase 1 registration: hard capacity, database deadline, RLS, and the
-- organizer/staff correction audit. Everything rolls back.
begin;

create extension if not exists pgtap;

select plan(26);

insert into auth.users (id, email, raw_user_meta_data) values
  ('c1000000-0000-4000-8000-000000000001', 'reg-organizer@example.test',
   '{"provider_id":"reg-organizer","user_name":"Reg Organizer"}'),
  ('c2000000-0000-4000-8000-000000000002', 'reg-member@example.test',
   '{"provider_id":"reg-member","user_name":"Reg Member"}'),
  ('c3000000-0000-4000-8000-000000000003', 'reg-other@example.test',
   '{"provider_id":"reg-other","user_name":"Reg Other"}'),
  ('c4000000-0000-4000-8000-000000000004', 'reg-staff@example.test',
   '{"provider_id":"reg-staff","user_name":"Reg Staff"}'),
  ('c5000000-0000-4000-8000-000000000005', 'reg-partner@example.test',
   '{"provider_id":"reg-partner","user_name":"Reg Partner"}');

insert into public.user_roles (user_id, role) values
  ('c4000000-0000-4000-8000-000000000004', 'admin'),
  ('c5000000-0000-4000-8000-000000000005', 'moderator');

-- Phase 4A: every fixture participant has a valid gamertag.
update public.profiles
set sot_gamertag = 'RG ' || right(replace(id::text, '-', ''), 8)
where sot_gamertag is null;

insert into public.events (
  id, title, slug, created_by, max_attendees, registration_closes_at
) values
  ('d1000000-0000-4000-8000-000000000001', 'Open event', 'reg-open',
   'c1000000-0000-4000-8000-000000000001', 2, now() + interval '1 day'),
  ('d2000000-0000-4000-8000-000000000002', 'No registration', 'reg-null',
   'c1000000-0000-4000-8000-000000000001', 2, null),
  ('d3000000-0000-4000-8000-000000000003', 'Deadline event', 'reg-deadline',
   'c1000000-0000-4000-8000-000000000001', 5, now() + interval '1 day'),
  ('d4000000-0000-4000-8000-000000000004', 'Cancelled event', 'reg-cancelled',
   'c1000000-0000-4000-8000-000000000001', 2, now() + interval '1 day'),
  ('d5000000-0000-4000-8000-000000000005', 'Capacity event', 'reg-capacity',
   'c1000000-0000-4000-8000-000000000001', 1, now() + interval '1 day'),
  ('d6000000-0000-4000-8000-000000000006', 'Pending event', 'reg-pending',
   'c1000000-0000-4000-8000-000000000001', 2, now() + interval '1 day'),
  ('d7000000-0000-4000-8000-000000000007', 'Completed event', 'reg-completed',
   'c1000000-0000-4000-8000-000000000001', 2, now() + interval '1 day');

-- Approve the campaign fixtures as Staff. The pending fixture stays pending.
set local request.jwt.claims = '{"sub":"c4000000-0000-4000-8000-000000000004","role":"authenticated"}';
update public.events
set review_status = 'approved', status = 'published'
where id in (
  'd1000000-0000-4000-8000-000000000001',
  'd2000000-0000-4000-8000-000000000002',
  'd3000000-0000-4000-8000-000000000003',
  'd4000000-0000-4000-8000-000000000004',
  'd5000000-0000-4000-8000-000000000005'
);
update public.events
set review_status = 'approved', status = 'completed'
where id = 'd7000000-0000-4000-8000-000000000007';

-- Build the fixtures through the public role, not as postgres.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c2000000-0000-4000-8000-000000000002","role":"authenticated"}';
insert into public.event_registrations (event_id, user_id) values
  ('d1000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000002'),
  ('d3000000-0000-4000-8000-000000000003', 'c2000000-0000-4000-8000-000000000002'),
  ('d4000000-0000-4000-8000-000000000004', 'c2000000-0000-4000-8000-000000000002'),
  ('d5000000-0000-4000-8000-000000000005', 'c2000000-0000-4000-8000-000000000002');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"c3000000-0000-4000-8000-000000000003","role":"authenticated"}';
insert into public.event_registrations (event_id, user_id)
values ('d3000000-0000-4000-8000-000000000003', 'c3000000-0000-4000-8000-000000000003');
reset role;

select is(
  (select count(*) from public.event_registrations
   where event_id = 'd1000000-0000-4000-8000-000000000001'
     and user_id = 'c2000000-0000-4000-8000-000000000002'),
  1::bigint,
  'a member can register for an open event'
);

select is(
  (select count(*) from public.event_registrations
   where event_id = 'd5000000-0000-4000-8000-000000000005'),
  1::bigint,
  'the first request takes the only capacity slot'
);

-- Full event.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c3000000-0000-4000-8000-000000000003","role":"authenticated"}';
select throws_ok(
  $$insert into public.event_registrations (event_id, user_id)
    values ('d5000000-0000-4000-8000-000000000005', 'c3000000-0000-4000-8000-000000000003')$$,
  'P0001', 'event is full',
  'a second request for the last slot is rejected'
);

-- Disabled, pending, and completed events.
select throws_ok(
  $$insert into public.event_registrations (event_id, user_id)
    values ('d2000000-0000-4000-8000-000000000002', 'c3000000-0000-4000-8000-000000000003')$$,
  'P0001', 'registration is not open for this event',
  'a null registration window rejects registration'
);
select throws_ok(
  $$insert into public.event_registrations (event_id, user_id)
    values ('d6000000-0000-4000-8000-000000000006', 'c3000000-0000-4000-8000-000000000003')$$,
  'P0001', 'registration is not open for this event',
  'a pending event rejects registration'
);
select throws_ok(
  $$insert into public.event_registrations (event_id, user_id)
    values ('d7000000-0000-4000-8000-000000000007', 'c3000000-0000-4000-8000-000000000003')$$,
  'P0001', 'registration is not open for this event',
  'a completed event rejects registration'
);
reset role;

-- Cancel the event after one registration exists.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c4000000-0000-4000-8000-000000000004","role":"authenticated"}';
update public.events
set status = 'cancelled'
where id = 'd4000000-0000-4000-8000-000000000004';
reset role;

select is(
  (select status::text from public.event_registrations
   where event_id = 'd4000000-0000-4000-8000-000000000004'
     and user_id = 'c2000000-0000-4000-8000-000000000002'),
  'registered',
  'cancelling an event leaves existing registrations intact'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"c3000000-0000-4000-8000-000000000003","role":"authenticated"}';
select throws_ok(
  $$insert into public.event_registrations (event_id, user_id)
    values ('d4000000-0000-4000-8000-000000000004', 'c3000000-0000-4000-8000-000000000003')$$,
  'P0001', 'registration is not open for this event',
  'a cancelled event rejects new registration'
);
reset role;

-- Move the deadline into the past as Staff.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c4000000-0000-4000-8000-000000000004","role":"authenticated"}';
update public.events
set registration_closes_at = now() - interval '1 hour'
where id = 'd3000000-0000-4000-8000-000000000003';
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"c2000000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok(
  $$insert into public.event_registrations (event_id, user_id)
    values ('d3000000-0000-4000-8000-000000000003', 'c2000000-0000-4000-8000-000000000002')$$,
  'P0001', 'registration has closed',
  'a direct insert after the deadline is rejected'
);
select throws_ok(
  $$update public.event_registrations
    set status = 'cancelled'
    where event_id = 'd3000000-0000-4000-8000-000000000003'
      and user_id = 'c2000000-0000-4000-8000-000000000002'$$,
  'P0001', 'registration changes are closed',
  'a member cannot change status after the deadline'
);
reset role;

-- Organizer correction after the deadline.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select lives_ok(
  $$update public.event_registrations
    set status = 'cancelled'
    where event_id = 'd3000000-0000-4000-8000-000000000003'
      and user_id = 'c2000000-0000-4000-8000-000000000002'$$,
  'an organizer can cancel after the deadline'
);
reset role;

select ok(
  exists (
    select 1 from public.audit_log
    where action = 'event_registration_status_corrected'
      and target_ref = 'd3000000-0000-4000-8000-000000000003:c2000000-0000-4000-8000-000000000002'
      and actor_id = 'c1000000-0000-4000-8000-000000000001'
      and metadata ->> 'actor_role' = 'organizer'
      and before = '{"status":"registered"}'::jsonb
      and after = '{"status":"cancelled"}'::jsonb
  ),
  'organizer cancellation after the deadline writes organizer before/after audit'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select lives_ok(
  $$update public.event_registrations
    set status = 'registered'
    where event_id = 'd3000000-0000-4000-8000-000000000003'
      and user_id = 'c2000000-0000-4000-8000-000000000002'$$,
  'an organizer can reinstate after the deadline when a slot exists'
);
reset role;

select ok(
  exists (
    select 1 from public.audit_log
    where action = 'event_registration_status_corrected'
      and target_ref = 'd3000000-0000-4000-8000-000000000003:c2000000-0000-4000-8000-000000000002'
      and actor_id = 'c1000000-0000-4000-8000-000000000001'
      and metadata ->> 'actor_role' = 'organizer'
      and before = '{"status":"cancelled"}'::jsonb
      and after = '{"status":"registered"}'::jsonb
  ),
  'organizer reinstatement writes organizer before/after audit'
);

-- Staff correction after the deadline.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c4000000-0000-4000-8000-000000000004","role":"authenticated"}';
select lives_ok(
  $$update public.event_registrations
    set status = 'cancelled'
    where event_id = 'd3000000-0000-4000-8000-000000000003'
      and user_id = 'c3000000-0000-4000-8000-000000000003'$$,
  'Staff can correct after the deadline'
);
reset role;

select ok(
  exists (
    select 1 from public.audit_log
    where action = 'event_registration_status_corrected'
      and target_ref = 'd3000000-0000-4000-8000-000000000003:c3000000-0000-4000-8000-000000000003'
      and actor_id = 'c4000000-0000-4000-8000-000000000004'
      and metadata ->> 'actor_role' = 'staff'
      and before = '{"status":"registered"}'::jsonb
      and after = '{"status":"cancelled"}'::jsonb
  ),
  'Staff correction records the acting Staff member and actor_role staff'
);

-- Self-service before the deadline is not an organizer correction.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c2000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok(
  $$update public.event_registrations
    set status = 'cancelled'
    where event_id = 'd1000000-0000-4000-8000-000000000001'
      and user_id = 'c2000000-0000-4000-8000-000000000002'$$,
  'a member can cancel before the deadline'
);
reset role;

select is(
  (select count(*) from public.audit_log
   where action = 'event_registration_status_corrected'
     and target_ref = 'd1000000-0000-4000-8000-000000000001:c2000000-0000-4000-8000-000000000002'),
  0::bigint,
  'self-service cancellation does not write a correction audit row'
);

-- RLS read shape.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c3000000-0000-4000-8000-000000000003","role":"authenticated"}';
select is(
  (select count(*) from public.event_registrations
   where event_id = 'd1000000-0000-4000-8000-000000000001'),
  0::bigint,
  'another member cannot read the registration'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(
  (select count(*) from public.event_registrations
   where event_id = 'd1000000-0000-4000-8000-000000000001'),
  1::bigint,
  'the organizer can read registrations for their event'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"c4000000-0000-4000-8000-000000000004","role":"authenticated"}';
select is(
  (select count(*) from public.event_registrations
   where event_id = 'd1000000-0000-4000-8000-000000000001'),
  1::bigint,
  'Staff can read registrations'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"c5000000-0000-4000-8000-000000000005","role":"authenticated"}';
select is(
  (select count(*) from public.event_registrations
   where event_id = 'd1000000-0000-4000-8000-000000000001'),
  0::bigint,
  'a non-organizer Partner cannot read the registrations'
);
reset role;

-- The new event field is tracked by the existing event audit trigger.
select ok(
  exists (
    select 1 from public.audit_log
    where action = 'event_updated'
      and target_id = 'd3000000-0000-4000-8000-000000000003'
      and before ? 'registration_closes_at'
      and after ? 'registration_closes_at'
      and after ->> 'registration_closes_at' is not null
  ),
  'changing registration_closes_at is recorded in event before/after'
);

select ok(
  (select relrowsecurity from pg_class
   where oid = 'public.event_registrations'::regclass)
  and not exists (
    select 1 from pg_policy
    where polrelid = 'public.event_registrations'::regclass
      and polcmd = 'd'
  )
  and not has_table_privilege('authenticated', 'public.event_registrations', 'DELETE')
  and not has_table_privilege('authenticated', 'public.event_registrations', 'TRUNCATE')
  and not has_table_privilege('anon', 'public.event_registrations', 'SELECT')
  and not has_table_privilege('anon', 'public.event_registrations', 'INSERT'),
  'registration has RLS, no delete policy, and no client truncate or anon access'
);

select ok(
  exists (
    select 1 from pg_trigger
    where tgrelid = 'public.event_registrations'::regclass
      and tgname = 'event_registrations_audit_organizer'
      and not tgisinternal
      and (tgtype::int & 2) = 0
      and (tgtype::int & 16) <> 0
  ),
  'the organizer/staff audit trigger is AFTER UPDATE'
);

select ok(
  not has_function_privilege('anon', 'public.guard_event_registration_slot()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.guard_event_registration_slot()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.guard_event_registration_status()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.guard_event_registration_status()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.audit_event_registration_organizer()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.audit_event_registration_organizer()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.audit_event_change()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.audit_event_change()', 'EXECUTE')
  and has_function_privilege('service_role', 'public.audit_event_registration_organizer()', 'EXECUTE'),
  'client roles cannot execute the security-definer registration triggers'
);

select * from finish();
rollback;
