-- 0077: event review notifications go only to the submitter and Staff/Guardians.
begin;

create extension if not exists pgtap;

select plan(10);

insert into auth.users (id, email, raw_user_meta_data) values
  ('ea000000-0000-4000-8000-000000000001', 'review-author@example.test',
   '{"provider_id":"review-author","user_name":"Review Author"}'),
  ('ea000000-0000-4000-8000-000000000002', 'review-staff@example.test',
   '{"provider_id":"review-staff","user_name":"Review Staff"}'),
  ('ea000000-0000-4000-8000-000000000003', 'review-partner@example.test',
   '{"provider_id":"review-partner","user_name":"Review Partner"}');

insert into public.user_roles (user_id, role) values
  ('ea000000-0000-4000-8000-000000000002', 'admin'),
  ('ea000000-0000-4000-8000-000000000003', 'moderator');

set local role authenticated;
set local request.jwt.claims = '{"sub":"ea000000-0000-4000-8000-000000000001","role":"authenticated"}';
insert into public.events (id, title, slug, created_by, region, starts_at)
values (
  'fb000000-0000-4000-8000-000000000001',
  'Notification review event',
  'notification-review-event',
  'ea000000-0000-4000-8000-000000000001',
  'Asia',
  now() + interval '2 days'
);
reset role;

select is(
  (select count(*)::int from public.notifications
   where event_id = 'fb000000-0000-4000-8000-000000000001'
     and user_id = 'ea000000-0000-4000-8000-000000000001'
     and kind = 'event_submitted'),
  1,
  'the submitter receives one submission receipt'
);

select is(
  (select count(*)::int from public.notifications
   where event_id = 'fb000000-0000-4000-8000-000000000001'
     and user_id = 'ea000000-0000-4000-8000-000000000002'
     and kind = 'event_review_request'),
  1,
  'Staff receives one review request'
);

select is(
  (select count(*)::int from public.notifications
   where event_id = 'fb000000-0000-4000-8000-000000000001'
     and user_id = 'ea000000-0000-4000-8000-000000000003'),
  0,
  'Partners do not receive event review notifications'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"ea000000-0000-4000-8000-000000000002","role":"authenticated"}';
update public.events
set review_status = 'approved', status = 'published'
where id = 'fb000000-0000-4000-8000-000000000001';
reset role;

select is(
  (select count(*)::int from public.notifications
   where event_id = 'fb000000-0000-4000-8000-000000000001'
     and user_id = 'ea000000-0000-4000-8000-000000000001'
     and kind = 'event_approved'),
  1,
  'the submitter receives the approval decision'
);

select is(
  (select href from public.notifications
   where event_id = 'fb000000-0000-4000-8000-000000000001'
     and user_id = 'ea000000-0000-4000-8000-000000000001'
     and kind = 'event_approved'),
  '/events/fb000000-0000-4000-8000-000000000001',
  'the approval notification links to the event'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"ea000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(
  (select count(*)::int from public.notifications),
  2,
  'a Pirate can read only their own two notifications'
);
reset role;

-- An event can outlive its creator: events.created_by is ON DELETE SET NULL.
-- Entering review and approving it must not try to notify a NULL recipient.
select lives_ok($$
  insert into public.events (id, title, slug, created_by, region, starts_at, review_status)
  values (
    'fb000000-0000-4000-8000-000000000002',
    'Orphaned notification event',
    'orphaned-notification-event',
    null,
    'Asia',
    now() + interval '3 days',
    'pending'
  )
$$, 'an event with no creator can enter review');

select is(
  (select count(*)::int from public.notifications
   where event_id = 'fb000000-0000-4000-8000-000000000002'
     and user_id = 'ea000000-0000-4000-8000-000000000002'
     and kind = 'event_review_request'),
  1,
  'Staff still receives the review request for an orphaned event'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"ea000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok($$
  update public.events
  set review_status = 'approved', status = 'published'
  where id = 'fb000000-0000-4000-8000-000000000002'
$$, 'an orphaned event can be approved by Staff');
reset role;

select is(
  (select count(*)::int from public.notifications
   where event_id = 'fb000000-0000-4000-8000-000000000002'
     and kind = 'event_approved'),
  0,
  'no decision notification is created without a creator'
);

select * from finish();
rollback;
