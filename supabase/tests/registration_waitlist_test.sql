-- Registration waitlists, confirmations, reminders, and roster export.
begin;

create extension if not exists pgtap;
select plan(33);

insert into auth.users (id, email, raw_user_meta_data) values
  ('e1000000-0000-4000-8000-000000000001', 'waitlist-organizer@example.test', '{"provider_id":"discord-waitlist-organizer","user_name":"Organizer"}'),
  ('e1000000-0000-4000-8000-000000000002', 'waitlist-one@example.test', '{"provider_id":"discord-waitlist-one","user_name":"One"}'),
  ('e1000000-0000-4000-8000-000000000003', 'waitlist-two@example.test', '{"provider_id":"discord-waitlist-two","user_name":"Two"}'),
  ('e1000000-0000-4000-8000-000000000004', 'waitlist-notag@example.test', '{"provider_id":"discord-waitlist-notag","user_name":"No Tag"}'),
  ('e1000000-0000-4000-8000-000000000005', 'waitlist-four@example.test', '{"provider_id":"discord-waitlist-four","user_name":"Four"}'),
  ('e1000000-0000-4000-8000-000000000006', 'waitlist-captain-a@example.test', '{"provider_id":"discord-waitlist-captain-a","user_name":"Captain A"}'),
  ('e1000000-0000-4000-8000-000000000007', 'waitlist-member-a@example.test', '{"provider_id":"discord-waitlist-member-a","user_name":"Member A"}'),
  ('e1000000-0000-4000-8000-000000000008', 'waitlist-captain-b@example.test', '{"provider_id":"discord-waitlist-captain-b","user_name":"Captain B"}'),
  ('e1000000-0000-4000-8000-000000000009', 'waitlist-member-b@example.test', '{"provider_id":"discord-waitlist-member-b","user_name":"Member B"}'),
  ('e1000000-0000-4000-8000-000000000010', 'waitlist-outsider@example.test', '{"provider_id":"discord-waitlist-outsider","user_name":"Outsider"}');

update public.profiles set
  display_name = case id
    when 'e1000000-0000-4000-8000-000000000001' then 'Waitlist Organizer'
    when 'e1000000-0000-4000-8000-000000000002' then 'Waitlist One'
    when 'e1000000-0000-4000-8000-000000000003' then 'Waitlist Two'
    when 'e1000000-0000-4000-8000-000000000004' then 'Waitlist No Tag'
    when 'e1000000-0000-4000-8000-000000000005' then 'Waitlist Four'
    when 'e1000000-0000-4000-8000-000000000006' then 'Waitlist Captain A'
    when 'e1000000-0000-4000-8000-000000000007' then 'Waitlist Member A'
    when 'e1000000-0000-4000-8000-000000000008' then 'Waitlist Captain B'
    when 'e1000000-0000-4000-8000-000000000009' then 'Waitlist Member B'
    else 'Waitlist Outsider'
  end,
  sot_gamertag = case id
    when 'e1000000-0000-4000-8000-000000000004' then null
    when 'e1000000-0000-4000-8000-000000000001' then 'WT Organizer'
    when 'e1000000-0000-4000-8000-000000000002' then 'WT One'
    when 'e1000000-0000-4000-8000-000000000003' then 'WT Two'
    when 'e1000000-0000-4000-8000-000000000005' then 'WT Four'
    when 'e1000000-0000-4000-8000-000000000006' then 'WT Five'
    when 'e1000000-0000-4000-8000-000000000007' then 'WT Six'
    when 'e1000000-0000-4000-8000-000000000008' then 'WT Seven'
    when 'e1000000-0000-4000-8000-000000000009' then 'WT Eight'
    else 'WT Outsider'
  end,
  visibility = 'public'::public.profile_visibility
where id between 'e1000000-0000-4000-8000-000000000001' and 'e1000000-0000-4000-8000-000000000010';

insert into public.profile_private (user_id, region, twitch_url)
values ('e1000000-0000-4000-8000-000000000002', 'Private Region', 'https://www.twitch.tv/privateone');

insert into public.events (
  id, title, slug, created_by, starts_at, ends_at, registration_closes_at,
  registration_format, max_attendees, crew_main_size, crew_substitutes_allowed,
  crew_max_substitutes, status, review_status
) values
  ('f1000000-0000-4000-8000-000000000001', 'Waitlist Solo', 'waitlist-solo',
   'e1000000-0000-4000-8000-000000000001', now() + interval '12 hours',
   now() + interval '14 hours', now() + interval '12 hours', 'solo', 1,
   null, false, 0, 'published', 'approved'),
  ('f1000000-0000-4000-8000-000000000002', 'Waitlist Crew', 'waitlist-crew',
   'e1000000-0000-4000-8000-000000000001', now() + interval '2 days',
   now() + interval '2 days 2 hours', now() + interval '1 day', 'crew', 2,
   2, false, 0, 'published', 'approved');

set local request.jwt.claims = '{"role":"service_role"}';
update public.events
set status = 'published', review_status = 'approved'
where id in ('f1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000002');

-- Solo: one spot, two queued pirates, and one pirate without a gamertag.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is(public.register_for_event('f1000000-0000-4000-8000-000000000001')::text, 'registered', 'the first solo pirate takes the only spot');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000003","role":"authenticated"}';
select is(public.register_for_event('f1000000-0000-4000-8000-000000000001')::text, 'waitlisted', 'a solo pirate joins the waitlist when the event is full');
reset role;

select is(
  (select waitlisted_at is not null from public.event_registrations
   where event_id = 'f1000000-0000-4000-8000-000000000001'
     and user_id = 'e1000000-0000-4000-8000-000000000003'),
  true,
  'waitlist time is recorded for FIFO ordering'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000004","role":"authenticated"}';
select throws_ok(
  $$select public.register_for_event('f1000000-0000-4000-8000-000000000001')$$,
  'P0001', 'Sea of Thieves gamertag is required to register for this event',
  'a solo pirate without a gamertag cannot join the waitlist'
);
reset role;

select is(
  (select count(*)::int from public.notifications
   where user_id = 'e1000000-0000-4000-8000-000000000002'
     and kind = 'registration_confirmed'),
  1,
  'solo registration creates a confirmation notification'
);
select is(
  (select count(*)::int from public.notifications
   where user_id = 'e1000000-0000-4000-8000-000000000003'
     and kind = 'waitlist_joined'),
  1,
  'joining the waitlist creates a waitlist notification'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000005","role":"authenticated"}';
select is(public.register_for_event('f1000000-0000-4000-8000-000000000001')::text, 'waitlisted', 'a second pirate queues behind the first');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok(
  $$update public.event_registrations set status = 'cancelled'
    where event_id = 'f1000000-0000-4000-8000-000000000001'
      and user_id = 'e1000000-0000-4000-8000-000000000002'$$,
  'the registered pirate can cancel'
);
reset role;

select is(
  (select status::text from public.event_registrations
   where event_id = 'f1000000-0000-4000-8000-000000000001'
     and user_id = 'e1000000-0000-4000-8000-000000000003'),
  'registered',
  'cancelling the registered pirate promotes the first waitlisted pirate'
);
select is(
  (select count(*)::int from public.notifications
   where user_id = 'e1000000-0000-4000-8000-000000000003'
     and kind = 'waitlist_promoted'),
  1,
  'automatic promotion creates a waitlist promotion notification'
);
select is(
  (select status::text from public.event_registrations
   where event_id = 'f1000000-0000-4000-8000-000000000001'
     and user_id = 'e1000000-0000-4000-8000-000000000005'),
  'waitlisted',
  'the later waitlisted pirate stays queued'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000003","role":"authenticated"}';
select lives_ok(
  $$update public.event_registrations set status = 'cancelled'
    where event_id = 'f1000000-0000-4000-8000-000000000001'
      and user_id = 'e1000000-0000-4000-8000-000000000003'$$,
  'the promoted pirate can cancel'
);
reset role;

select is(
  (select status::text from public.event_registrations
   where event_id = 'f1000000-0000-4000-8000-000000000001'
     and user_id = 'e1000000-0000-4000-8000-000000000005'),
  'registered',
  'the next waitlisted pirate is promoted in FIFO order'
);

select is(public.queue_event_reminders(now()), 2, 'the reminder job queues deadline and start reminders');
select is(public.queue_event_reminders(now()), 0, 'running the reminder job again does not duplicate reminders');
select is(
  (select count(*)::int from public.notifications
   where user_id = 'e1000000-0000-4000-8000-000000000005'
     and kind in ('deadline_reminder', 'event_start_reminder')),
  2,
  'each registered pirate receives both reminders'
);
select is(
  (select count(*)::int from public.notifications
   where user_id = 'e1000000-0000-4000-8000-000000000002'
     and (body ilike '%waitlist-one@example.test%'
          or body ilike '%discord-waitlist-one%'
          or title ilike '%discord-waitlist-one%')),
  0,
  'notifications never contain email or Discord identity'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000003","role":"authenticated"}';
update public.notifications set read_at = now()
where user_id = 'e1000000-0000-4000-8000-000000000003' and kind = 'waitlist_promoted';
select is(
  (select count(*)::int from public.notifications
   where user_id = 'e1000000-0000-4000-8000-000000000003'
     and kind = 'waitlist_promoted' and read_at is not null),
  1,
  'a pirate can mark their own notification as read'
);
select throws_ok(
  $$update public.notifications set title = 'Hijacked'
    where user_id = 'e1000000-0000-4000-8000-000000000003'
      and kind = 'waitlist_promoted'$$,
  'P0001', 'only the read state of a notification can be changed',
  'a pirate cannot rewrite notification content'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is(
  (select count(*)::int from public.notifications
   where user_id = 'e1000000-0000-4000-8000-000000000003'),
  0,
  'a pirate cannot read another pirate notifications'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000010","role":"authenticated"}';
select throws_ok(
  $$select * from public.get_event_roster_export('f1000000-0000-4000-8000-000000000001')$$,
  'P0001', 'registration management permission required',
  'a non-organizer cannot export the roster'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(
  (select count(*)::int from public.get_event_roster_export('f1000000-0000-4000-8000-000000000001')
   where sot_gamertag = 'WT Four' and status = 'registered'),
  1,
  'the organizer export includes the registered gamertag and status'
);
select is(
  (select count(*)::int from public.get_event_roster_export('f1000000-0000-4000-8000-000000000001') x
   where row_to_json(x)::text ilike '%waitlist-one@example.test%'
      or row_to_json(x)::text ilike '%discord-waitlist-one%'
      or row_to_json(x)::text ilike '%Private Region%'
      or row_to_json(x)::text ilike '%twitch.tv%'),
  0,
  'the export excludes email, Discord, private region, and streaming links'
);
reset role;

-- Crew: a full crew event queues a whole crew, and the crew can keep building.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000006","role":"authenticated"}';
select public.create_event_crew('f1000000-0000-4000-8000-000000000002', 'Crew Alpha');
select public.add_event_crew_member(
  (select id from public.event_crews where event_id = 'f1000000-0000-4000-8000-000000000002'
    and captain_id = 'e1000000-0000-4000-8000-000000000006'),
  'e1000000-0000-4000-8000-000000000007', 'main'
);
reset role;

select is(public.event_active_participant_count('f1000000-0000-4000-8000-000000000002'), 2, 'the first crew fills the crew event');

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000008","role":"authenticated"}';
select public.create_event_crew('f1000000-0000-4000-8000-000000000002', 'Crew Bravo');
reset role;

select is(
  (select status::text from public.event_crews
   where event_id = 'f1000000-0000-4000-8000-000000000002'
     and captain_id = 'e1000000-0000-4000-8000-000000000008'),
  'waitlisted',
  'a new crew joins the waitlist when the crew event is full'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000008","role":"authenticated"}';
select lives_ok(
  $$select public.add_event_crew_member(
      (select id from public.event_crews where event_id = 'f1000000-0000-4000-8000-000000000002'
        and captain_id = 'e1000000-0000-4000-8000-000000000008'),
      'e1000000-0000-4000-8000-000000000009', 'main')$$,
  'a waitlisted crew can add another member'
);
reset role;

set local role anon;
select is(
  (select count(*)::int from public.get_public_event_roster('f1000000-0000-4000-8000-000000000002')),
  2,
  'the public roster hides the waitlisted crew'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000004","role":"authenticated"}';
select throws_ok(
  $$select public.create_event_crew('f1000000-0000-4000-8000-000000000002', 'No Tag Crew')$$,
  'P0001', 'a Sea of Thieves gamertag is required to register a crew',
  'a crew captain without a gamertag cannot join the crew waitlist'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000006","role":"authenticated"}';
select lives_ok(
  $$select public.set_event_crew_status(
      (select id from public.event_crews where event_id = 'f1000000-0000-4000-8000-000000000002'
        and captain_id = 'e1000000-0000-4000-8000-000000000006'), 'cancelled')$$,
  'the registered crew can withdraw'
);
reset role;

select is(
  (select status::text from public.event_crews
   where event_id = 'f1000000-0000-4000-8000-000000000002'
     and captain_id = 'e1000000-0000-4000-8000-000000000008'),
  'registered',
  'the whole waitlisted crew is promoted when capacity opens'
);
select is(public.event_active_participant_count('f1000000-0000-4000-8000-000000000002'), 2, 'the promoted crew consumes both open spots');
select is(
  (select count(*)::int from public.notifications
   where kind = 'crew_promoted'
     and user_id in ('e1000000-0000-4000-8000-000000000008', 'e1000000-0000-4000-8000-000000000009')),
  2,
  'every member of the promoted crew receives a promotion notification'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(
  (select count(*)::int from public.get_event_roster_export('f1000000-0000-4000-8000-000000000002')
   where sot_gamertag = 'WT Eight' and crew_name = 'Crew Bravo'),
  1,
  'the crew export includes promoted members and their crew name'
);
reset role;

select * from finish();
rollback;
