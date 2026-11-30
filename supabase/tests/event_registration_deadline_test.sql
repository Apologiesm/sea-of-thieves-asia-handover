-- 0057: registration may close at the event start, but never after it.
-- Everything rolls back.
begin;

create extension if not exists pgtap;

select plan(4);

insert into auth.users (id, email, raw_user_meta_data) values
  ('e9000000-0000-4000-8000-000000000001', 'deadline-organizer@example.test',
   '{"provider_id":"deadline-organizer","user_name":"Deadline Organizer"}');

insert into public.events (
  id, title, slug, created_by, starts_at, registration_closes_at
) values (
  'f9000000-0000-4000-8000-000000000001', 'Deadline event', 'deadline-event',
  'e9000000-0000-4000-8000-000000000001',
  now() + interval '2 days', now() + interval '1 day'
);

select throws_ok(
  $$insert into public.events (
      id, title, slug, created_by, starts_at, registration_closes_at
    ) values (
      'f9000000-0000-4000-8000-000000000002', 'Late deadline event', 'late-deadline-event',
      'e9000000-0000-4000-8000-000000000001',
      now() + interval '1 day', now() + interval '2 days'
    )$$,
  'P0001',
  'registration cannot close after the event starts',
  'inserting a deadline after the start is blocked'
);

select throws_ok(
  $$update public.events
    set registration_closes_at = now() + interval '3 days'
    where id = 'f9000000-0000-4000-8000-000000000001'$$,
  'P0001',
  'registration cannot close after the event starts',
  'moving an existing deadline after the start is blocked'
);

select lives_ok(
  $$update public.events
    set registration_closes_at = starts_at
    where id = 'f9000000-0000-4000-8000-000000000001'$$,
  'registration may close exactly at the start'
);

select lives_ok(
  $$update public.events
    set registration_closes_at = null
    where id = 'f9000000-0000-4000-8000-000000000001'$$,
  'an event may return to RSVP mode'
);

select * from finish();
rollback;
