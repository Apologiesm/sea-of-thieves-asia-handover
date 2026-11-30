-- 0055: once registrations exist, clearing the deadline cannot switch the
-- event from registration mode back to RSVP mode. Everything rolls back.
begin;

create extension if not exists pgtap;

select plan(5);

insert into auth.users (id, email, raw_user_meta_data) values
  ('e1000000-0000-4000-8000-000000000001', 'mode-organizer@example.test',
   '{"provider_id":"mode-organizer","user_name":"Mode Organizer"}'),
  ('e2000000-0000-4000-8000-000000000002', 'mode-member@example.test',
   '{"provider_id":"mode-member","user_name":"Mode Member"}'),
  ('e3000000-0000-4000-8000-000000000003', 'mode-staff@example.test',
   '{"provider_id":"mode-staff","user_name":"Mode Staff"}');

insert into public.user_roles (user_id, role) values
  ('e3000000-0000-4000-8000-000000000003', 'admin');

-- Phase 4A: every fixture participant has a valid gamertag.
update public.profiles
set sot_gamertag = 'MD ' || right(replace(id::text, '-', ''), 8)
where sot_gamertag is null;

insert into public.events (
  id, title, slug, created_by, max_attendees, registration_closes_at
) values
  ('f1000000-0000-4000-8000-000000000001', 'Registration event', 'mode-registration',
   'e1000000-0000-4000-8000-000000000001', 2, now() + interval '1 day'),
  ('f2000000-0000-4000-8000-000000000002', 'RSVP event', 'mode-rsvp',
   'e1000000-0000-4000-8000-000000000001', 2, null);

set local request.jwt.claims = '{"sub":"e3000000-0000-4000-8000-000000000003","role":"authenticated"}';
update public.events
set review_status = 'approved', status = 'published'
where id in (
  'f1000000-0000-4000-8000-000000000001',
  'f2000000-0000-4000-8000-000000000002'
);

-- A real registration gives the guard something to protect.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e2000000-0000-4000-8000-000000000002","role":"authenticated"}';
insert into public.event_registrations (event_id, user_id)
values ('f1000000-0000-4000-8000-000000000001', 'e2000000-0000-4000-8000-000000000002');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_ok(
  $$update public.events
    set registration_closes_at = null
    where id = 'f1000000-0000-4000-8000-000000000001'$$,
  'P0001',
  'registration mode cannot be disabled while registrations exist',
  'clearing the deadline is blocked once a registration exists'
);

select lives_ok(
  $$update public.events
    set registration_closes_at = now() - interval '1 hour'
    where id = 'f1000000-0000-4000-8000-000000000001'$$,
  'moving the deadline into the past is allowed'
);

select throws_ok(
  $$update public.events
    set registration_closes_at = null
    where id = 'f1000000-0000-4000-8000-000000000001'$$,
  'P0001',
  'registration mode cannot be disabled while registrations exist',
  'a past deadline still cannot be cleared while registrations exist'
);

-- An event with no registrations remains free to move between modes.
select lives_ok(
  $$update public.events
    set registration_closes_at = now() + interval '1 day'
    where id = 'f2000000-0000-4000-8000-000000000002'$$,
  'an event without registrations can enter registration mode'
);

select lives_ok(
  $$update public.events
    set registration_closes_at = null
    where id = 'f2000000-0000-4000-8000-000000000002'$$,
  'an event without registrations can return to RSVP mode'
);

select * from finish();
rollback;
