-- Phase 2 registration delegation: roster access, deadline bypass only for
-- explicitly authorized helpers, check-in, and correction audit. Rolls back.
begin;

create extension if not exists pgtap;

select plan(20);

insert into auth.users (id, email, raw_user_meta_data) values
  ('e1000000-0000-4000-8000-000000000001', 'reg-org@example.test',
   '{"provider_id":"reg-org","user_name":"Reg Organizer"}'),
  ('e1000000-0000-4000-8000-000000000002', 'reg-helper@example.test',
   '{"provider_id":"reg-helper","user_name":"Reg Helper"}'),
  ('e1000000-0000-4000-8000-000000000003', 'reg-helper-no-perm@example.test',
   '{"provider_id":"reg-helper-no-perm","user_name":"Reg Helper No Perm"}'),
  ('e1000000-0000-4000-8000-000000000004', 'reg-member@example.test',
   '{"provider_id":"reg-member","user_name":"Reg Member"}'),
  ('e1000000-0000-4000-8000-000000000005', 'reg-staff@example.test',
   '{"provider_id":"reg-staff","user_name":"Reg Staff"}');

insert into public.user_roles (user_id, role) values
  ('e1000000-0000-4000-8000-000000000005', 'admin');

-- Phase 4A: every fixture participant has a valid gamertag.
update public.profiles
set sot_gamertag = 'EH ' || right(replace(id::text, '-', ''), 8)
where sot_gamertag is null;

insert into public.events (id, title, slug, created_by, registration_closes_at) values
  ('f1000000-0000-4000-8000-000000000001', 'Registration delegation event',
   'registration-delegation-event', 'e1000000-0000-4000-8000-000000000001',
   now() + interval '1 day');

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000005","role":"authenticated"}';
select lives_ok(
  $$update public.events set review_status = 'approved', status = 'published'
    where id = 'f1000000-0000-4000-8000-000000000001'$$,
  'staff can approve the event for registration setup'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000004","role":"authenticated"}';
select lives_ok(
  $$insert into public.event_registrations (event_id, user_id, status)
    values ('f1000000-0000-4000-8000-000000000001',
            'e1000000-0000-4000-8000-000000000004', 'registered')$$,
  'a member can register before the deadline'
);
reset role;

update public.events
set registration_closes_at = now() - interval '1 minute'
where id = 'f1000000-0000-4000-8000-000000000001';

-- Invite one helper with registration management and one helper without it.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select public.create_event_helper_invite(
  'f1000000-0000-4000-8000-000000000001', repeat('1', 64),
  array['manage_registrations']::public.event_helper_permission[],
  now() + interval '1 day'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}';
select public.accept_event_helper_invite(repeat('1', 64));
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select public.create_event_helper_invite(
  'f1000000-0000-4000-8000-000000000001', repeat('2', 64),
  array['manage_announcements']::public.event_helper_permission[],
  now() + interval '1 day'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000003","role":"authenticated"}';
select public.accept_event_helper_invite(repeat('2', 64));
reset role;

-- Registration management is scoped to the assigned event and works after
-- the public cutoff.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is(
  (select count(*) from public.event_registrations
   where event_id = 'f1000000-0000-4000-8000-000000000001'),
  1::bigint,
  'a registration helper can read the assigned event roster'
);
select is(
  (select count(*) from public.get_event_roster('f1000000-0000-4000-8000-000000000001')),
  1::bigint,
  'the roster function is available to the registration helper'
);
select lives_ok(
  $$update public.event_registrations set checked_in_at = now()
    where event_id = 'f1000000-0000-4000-8000-000000000001'
      and user_id = 'e1000000-0000-4000-8000-000000000004'$$,
  'a helper can check in a registered member after the deadline'
);
select is(
  (select checked_in_by from public.event_registrations
   where event_id = 'f1000000-0000-4000-8000-000000000001'
     and user_id = 'e1000000-0000-4000-8000-000000000004'),
  'e1000000-0000-4000-8000-000000000002'::uuid,
  'check-in records the helper as the actor'
);
reset role;

select ok(
  exists (
    select 1 from public.audit_log
    where action = 'event_registration_checked_in'
      and actor_id = 'e1000000-0000-4000-8000-000000000002'
      and metadata ->> 'actor_role' = 'helper'
  ),
  'check-in is audited with the helper identity and role'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok(
  $$update public.event_registrations set status = 'cancelled'
    where event_id = 'f1000000-0000-4000-8000-000000000001'
      and user_id = 'e1000000-0000-4000-8000-000000000004'$$,
  'a helper can correct a registration after the deadline'
);
select ok(
  (select checked_in_at is null and checked_in_by is null
   from public.event_registrations
   where event_id = 'f1000000-0000-4000-8000-000000000001'
     and user_id = 'e1000000-0000-4000-8000-000000000004'),
  'cancelling a registration clears its check-in'
);
reset role;

select ok(
  exists (
    select 1 from public.audit_log
    where action = 'event_registration_status_corrected'
      and actor_id = 'e1000000-0000-4000-8000-000000000002'
      and metadata ->> 'actor_role' = 'helper'
      and before ->> 'status' = 'registered'
      and after ->> 'status' = 'cancelled'
  ),
  'helper correction is audited with structured before and after status'
);
select ok(
  exists (
    select 1 from public.audit_log
    where action = 'event_registration_checkin_cleared'
      and actor_id = 'e1000000-0000-4000-8000-000000000002'
  ),
  'clearing attendance during cancellation is audited'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok(
  $$update public.event_registrations set status = 'registered'
    where event_id = 'f1000000-0000-4000-8000-000000000001'
      and user_id = 'e1000000-0000-4000-8000-000000000004'$$,
  'a helper can reinstate a registration after the deadline'
);
select is(
  (select status::text from public.event_registrations
   where event_id = 'f1000000-0000-4000-8000-000000000001'
     and user_id = 'e1000000-0000-4000-8000-000000000004'),
  'registered',
  'the helper reinstatement is persisted'
);
reset role;

-- The member's own controls remain deadline-bound.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000004","role":"authenticated"}';
select throws_ok(
  $$update public.event_registrations set status = 'cancelled'
    where event_id = 'f1000000-0000-4000-8000-000000000001'
      and user_id = 'e1000000-0000-4000-8000-000000000004'$$,
  'P0001',
  'registration changes are closed',
  'a member still cannot change their registration after the deadline'
);
reset role;

-- A helper without manage_registrations gets no roster access.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000003","role":"authenticated"}';
select is(
  (select count(*) from public.event_registrations
   where event_id = 'f1000000-0000-4000-8000-000000000001'),
  0::bigint,
  'a helper without registration permission cannot read the roster'
);
with changed as (
  update public.event_registrations set checked_in_at = now()
  where event_id = 'f1000000-0000-4000-8000-000000000001'
    and user_id = 'e1000000-0000-4000-8000-000000000004'
  returning 1
)
select is(
  (select count(*) from changed),
  0::bigint,
  'a helper without registration permission cannot change the roster'
);
select throws_ok(
  $$select * from public.get_event_roster('f1000000-0000-4000-8000-000000000001')$$,
  'P0001',
  'registration management permission required',
  'the roster function enforces the explicit permission'
);
reset role;

-- Revocation is immediate for registration access too.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select lives_ok(
  $$update public.event_helpers set status = 'revoked'
    where event_id = 'f1000000-0000-4000-8000-000000000001'
      and user_id = 'e1000000-0000-4000-8000-000000000002'$$,
  'the organizer can revoke the registration helper'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is(
  (select count(*) from public.event_registrations
   where event_id = 'f1000000-0000-4000-8000-000000000001'),
  0::bigint,
  'a revoked helper immediately loses registration visibility'
);
select throws_ok(
  $$select * from public.get_event_roster('f1000000-0000-4000-8000-000000000001')$$,
  'P0001',
  'registration management permission required',
  'a revoked helper immediately loses roster access'
);
reset role;

select * from finish();
rollback;
