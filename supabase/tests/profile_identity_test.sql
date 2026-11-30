-- Phase 4A: player identity, private fields, RLS, audit, and registration gates.
begin;

create extension if not exists pgtap;
select plan(41);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a5000000-0000-4000-8000-000000000001', 'alice@example.test', '{"provider_id":"discord-alice","user_name":"Alice"}'),
  ('a5000000-0000-4000-8000-000000000002', 'bob@example.test', '{"provider_id":"discord-bob","user_name":"Bob"}'),
  ('a5000000-0000-4000-8000-000000000003', 'admin@example.test', '{"provider_id":"discord-admin","user_name":"Admin"}'),
  ('a5000000-0000-4000-8000-000000000004', 'notag@example.test', '{"provider_id":"discord-notag","user_name":"No Tag"}'),
  ('a5000000-0000-4000-8000-000000000005', 'carol@example.test', '{"provider_id":"discord-carol","user_name":"Carol"}');

insert into public.user_roles (user_id, role)
values ('a5000000-0000-4000-8000-000000000003', 'admin');

update public.profiles
set display_name = case id
  when 'a5000000-0000-4000-8000-000000000001' then 'Alice'
  when 'a5000000-0000-4000-8000-000000000002' then 'Bob'
  when 'a5000000-0000-4000-8000-000000000003' then 'Admin'
  when 'a5000000-0000-4000-8000-000000000004' then 'No Tag'
  else 'Carol'
end,
sot_gamertag = case id
  when 'a5000000-0000-4000-8000-000000000001' then 'Alice Tide'
  when 'a5000000-0000-4000-8000-000000000002' then 'Bob Tide'
  when 'a5000000-0000-4000-8000-000000000003' then 'Admin Tide'
  when 'a5000000-0000-4000-8000-000000000005' then 'Carol Tide'
  else null
end
where id in (
  'a5000000-0000-4000-8000-000000000001',
  'a5000000-0000-4000-8000-000000000002',
  'a5000000-0000-4000-8000-000000000003',
  'a5000000-0000-4000-8000-000000000004',
  'a5000000-0000-4000-8000-000000000005'
);

-- Validation and normalization are database rules, not only UI rules.
select is(
  public.normalize_sot_gamertag('  Pirate   Anne  '),
  'Pirate Anne',
  'gamertags normalize whitespace'
);
select throws_ok(
  $$select public.normalize_sot_gamertag('ab')$$,
  'P0001', 'Use between 3 and 24 characters for your Sea of Thieves gamertag.',
  'short gamertags are rejected'
);
select throws_ok(
  $$select public.normalize_sot_gamertag('Bad!')$$,
  'P0001', 'Use only letters, numbers, spaces, underscores, periods, apostrophes, or hyphens in your Sea of Thieves gamertag.',
  'unsupported characters are rejected'
);
select throws_ok(
  $$select public.normalize_sot_gamertag('Captain')$$,
  'P0001', 'Choose your actual Sea of Thieves gamertag, not a placeholder.',
  'reserved placeholder gamertags are rejected'
);
select throws_ok(
  $$select public.normalize_sot_gamertag('9876543')$$,
  'P0001', 'A Sea of Thieves gamertag cannot contain only numbers.',
  'numeric-only gamertags are rejected'
);
select throws_ok(
  $$select public.normalize_sot_gamertag('aaaaa')$$,
  'P0001', 'That Sea of Thieves gamertag is too repetitive. Use your actual gamertag.',
  'repetitive gamertags are rejected'
);
select is(public.normalize_sot_gamertag('   '), null, 'a blank gamertag is allowed while not registering');

-- The single profile write RPC persists public identity and private details.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a5000000-0000-4000-8000-000000000001","role":"authenticated"}';
select public.save_player_profile(
  'Alice Prime',
  'Dread Tide',
  true,
  'Southeast Asia',
  'English',
  'xbox',
  'https://www.twitch.tv/alice',
  'https://www.youtube.com/@alice'
);
reset role;

select is(
  (select display_name from public.profiles where id = 'a5000000-0000-4000-8000-000000000001'),
  'Alice Prime',
  'the save RPC updates the display name'
);
select is(
  (select sot_gamertag from public.profiles where id = 'a5000000-0000-4000-8000-000000000001'),
  'Dread Tide',
  'the save RPC updates the gamertag'
);
select is(
  (select avatar_roster_visible from public.profiles where id = 'a5000000-0000-4000-8000-000000000001'),
  true,
  'avatar roster visibility is explicit opt-in'
);
select is(
  (select region from public.profile_private where user_id = 'a5000000-0000-4000-8000-000000000001'),
  'Southeast Asia',
  'the save RPC stores the private region'
);
select is(
  (select preferred_language from public.profile_private where user_id = 'a5000000-0000-4000-8000-000000000001'),
  'English',
  'the save RPC stores the preferred language'
);
select is(
  (select platform from public.profile_private where user_id = 'a5000000-0000-4000-8000-000000000001'),
  'xbox',
  'the save RPC stores the platform'
);
select is(
  (select twitch_url from public.profile_private where user_id = 'a5000000-0000-4000-8000-000000000001'),
  'https://www.twitch.tv/alice',
  'the save RPC stores the Twitch URL privately'
);
select is(
  (select youtube_url from public.profile_private where user_id = 'a5000000-0000-4000-8000-000000000001'),
  'https://www.youtube.com/@alice',
  'the save RPC stores the YouTube URL privately'
);
select is(
  (select stream_links_public from public.profile_private where user_id = 'a5000000-0000-4000-8000-000000000001'),
  false,
  'stream links are private by default'
);

-- Duplicate and display constraints.
select throws_ok(
  $$update public.profiles set sot_gamertag = 'dread tide' where id = 'a5000000-0000-4000-8000-000000000002'$$,
  '23505', null,
  'gamertags are unique case-insensitively'
);
select throws_ok(
  $$update public.profiles set display_name = 'A' where id = 'a5000000-0000-4000-8000-000000000001'$$,
  'P0001', 'Display name must be between 2 and 64 characters.',
  'display names enforce a two-character minimum'
);

-- Profiles and private fields are self-only, including for Staff.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a5000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is((select count(*)::int from public.profiles where id = 'a5000000-0000-4000-8000-000000000001'), 1, 'a member reads their own profile');
select is((select count(*)::int from public.profiles where id = 'a5000000-0000-4000-8000-000000000002'), 0, 'a member cannot read another profile');
select is((select count(*)::int from public.profile_private where user_id = 'a5000000-0000-4000-8000-000000000001'), 1, 'a member reads their own private details');
select is((select count(*)::int from public.profile_private where user_id = 'a5000000-0000-4000-8000-000000000002'), 0, 'a member cannot read another private profile');

set local request.jwt.claims = '{"sub":"a5000000-0000-4000-8000-000000000003","role":"authenticated"}';
select is((select count(*)::int from public.profiles where id = 'a5000000-0000-4000-8000-000000000001'), 0, 'Staff do not receive direct profile access');
select is((select count(*)::int from public.profile_private where user_id = 'a5000000-0000-4000-8000-000000000001'), 0, 'Staff do not receive direct private-profile access');
reset role;

set local role anon;
select throws_ok(
  $$select count(*) from public.profiles$$,
  '42501', null,
  'anonymous visitors cannot read profiles'
);
select throws_ok(
  $$select count(*) from public.profile_private$$,
  '42501', null,
  'anonymous visitors cannot read private profile details'
);
reset role;

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'public_profiles'),
  0,
  'the old public profile view is gone'
);

-- Write authorization and identity guards.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a5000000-0000-4000-8000-000000000002","role":"authenticated"}';
update public.profiles set display_name = 'Hijacked' where id = 'a5000000-0000-4000-8000-000000000001';
update public.profile_private set region = 'Hijacked Region' where user_id = 'a5000000-0000-4000-8000-000000000001';
reset role;
select is(
  (select display_name from public.profiles where id = 'a5000000-0000-4000-8000-000000000001'),
  'Alice Prime',
  'a member cannot update another profile'
);
select is(
  (select region from public.profile_private where user_id = 'a5000000-0000-4000-8000-000000000001'),
  'Southeast Asia',
  'a member cannot update another private profile'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a5000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_ok(
  $$update public.profiles set discord_id = 'hijacked' where id = 'a5000000-0000-4000-8000-000000000001'$$,
  'P0001', 'discord identity cannot be changed',
  'Discord identity fields cannot be changed by a member'
);
reset role;

-- Audit is structured and redacted.
select is(
  (select after ->> 'display_name' from public.audit_log
   where action = 'profile_updated'
     and target_id = 'a5000000-0000-4000-8000-000000000001'
     and after ? 'display_name'
   order by created_at desc, id desc limit 1),
  'Alice Prime',
  'profile updates record a structured display name'
);
select is(
  (select after ->> 'sot_gamertag' from public.audit_log
   where action = 'profile_gamertag_changed'
     and target_id = 'a5000000-0000-4000-8000-000000000001'
     and before ->> 'sot_gamertag' = 'Alice Tide'
     and after ->> 'sot_gamertag' = 'Dread Tide'
   order by created_at desc, id desc limit 1),
  'Dread Tide',
  'gamertag changes record the new gamertag'
);
select is(
  (select after ->> 'preferred_language' from public.audit_log
   where action = 'profile_private_updated'
     and target_id = 'a5000000-0000-4000-8000-000000000001'
     and after ? 'preferred_language'
   order by created_at desc, id desc limit 1),
  '[redacted]',
  'private values are redacted in audit rows'
);
select is(
  (select after ->> 'twitch_url' from public.audit_log
   where action = 'profile_private_updated'
     and target_id = 'a5000000-0000-4000-8000-000000000001'
     and after ? 'twitch_url'
   order by created_at desc, id desc limit 1),
  '[redacted]',
  'streaming URLs are redacted in audit rows'
);
select ok(
  not exists (
    select 1 from public.audit_log
    where target_id = 'a5000000-0000-4000-8000-000000000001'
      and (
        coalesce(before::text, '') like '%Southeast Asia%'
        or coalesce(after::text, '') like '%Southeast Asia%'
        or coalesce(before::text, '') like '%twitch.tv%'
        or coalesce(after::text, '') like '%twitch.tv%'
      )
  ),
  'profile audit rows contain no private region or streaming URL'
);

-- Audit failure rolls the protected mutation back.
create or replace function public.tmp_fail_profile_audit()
returns trigger
language plpgsql
as $$
begin
  raise exception 'audit unavailable';
end;
$$;
create trigger tmp_fail_profile_audit
  before insert on public.audit_log
  for each row when (new.action = 'profile_updated')
  execute function public.tmp_fail_profile_audit();

set local role authenticated;
set local request.jwt.claims = '{"sub":"a5000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_ok(
  $$update public.profiles set display_name = 'Broken Audit' where id = 'a5000000-0000-4000-8000-000000000001'$$,
  'P0001', 'audit unavailable',
  'an audit failure aborts the profile update'
);
reset role;
drop trigger tmp_fail_profile_audit on public.audit_log;
drop function public.tmp_fail_profile_audit();
select is(
  (select display_name from public.profiles where id = 'a5000000-0000-4000-8000-000000000001'),
  'Alice Prime',
  'the failed profile update rolls back'
);

-- A gamertag is required for solo and crew registration.
insert into public.events (
  id, title, slug, created_by, starts_at, ends_at, registration_closes_at,
  registration_format, crew_main_size, crew_substitutes_allowed, crew_max_substitutes, max_attendees
) values
  ('e5000000-0000-4000-8000-000000000001', 'Identity Solo', 'identity-solo',
   'a5000000-0000-4000-8000-000000000001', now() + interval '2 days', now() + interval '2 days 2 hours',
   now() + interval '1 day', 'solo', null, false, 0, 10),
  ('e5000000-0000-4000-8000-000000000002', 'Identity Crew', 'identity-crew',
   'a5000000-0000-4000-8000-000000000001', now() + interval '2 days', now() + interval '2 days 2 hours',
   now() + interval '1 day', 'crew', 4, true, 1, 10);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a5000000-0000-4000-8000-000000000003","role":"authenticated"}';
update public.events set review_status = 'approved', status = 'published'
where id in ('e5000000-0000-4000-8000-000000000001', 'e5000000-0000-4000-8000-000000000002');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a5000000-0000-4000-8000-000000000004","role":"authenticated"}';
select throws_ok(
  $$insert into public.event_registrations (event_id, user_id, status)
    values ('e5000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000004', 'registered')$$,
  'P0001', 'Sea of Thieves gamertag is required to register for this event',
  'solo registration without a gamertag is blocked'
);
select throws_ok(
  $$select public.create_event_crew('e5000000-0000-4000-8000-000000000002', 'No Tag Crew')$$,
  'P0001', 'a Sea of Thieves gamertag is required to register a crew',
  'crew registration without a gamertag is blocked'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a5000000-0000-4000-8000-000000000001","role":"authenticated"}';
insert into public.event_registrations (event_id, user_id, status)
values ('e5000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000001', 'registered');
select is(
  (select count(*)::int from public.event_registrations
   where event_id = 'e5000000-0000-4000-8000-000000000001'
     and user_id = 'a5000000-0000-4000-8000-000000000001'),
  1,
  'solo registration with a gamertag succeeds'
);
select ok(
  public.create_event_crew('e5000000-0000-4000-8000-000000000002', 'Dread Crew') is not null,
  'crew registration with a gamertag succeeds'
);
reset role;

select * from finish();
rollback;
