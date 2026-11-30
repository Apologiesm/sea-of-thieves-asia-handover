-- Export privacy, helper export audit, and Guardian/Staff people search.
begin;

create extension if not exists pgtap;
select plan(14);

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('e1000000-0000-4000-8000-000000000001', 'export-organizer@example.test', now(), '{"provider_id":"export-organizer","user_name":"export_organizer"}'),
  ('e2000000-0000-4000-8000-000000000002', 'export-helper@example.test', now(), '{"provider_id":"export-helper","user_name":"export_helper"}'),
  ('e3000000-0000-4000-8000-000000000003', 'export-member@example.test', now(), '{"provider_id":"export-member","user_name":"member_discord"}'),
  ('e4000000-0000-4000-8000-000000000004', 'export-admin@example.test', now(), '{"provider_id":"export-admin","user_name":"export_admin"}'),
  ('e5000000-0000-4000-8000-000000000005', 'export-guardian@example.test', now(), '{"provider_id":"export-guardian","user_name":"export_guardian"}'),
  ('e6000000-0000-4000-8000-000000000006', 'export-outsider@example.test', now(), '{"provider_id":"export-outsider","user_name":"export_outsider"}');

update public.profiles set
  display_name = case id
    when 'e1000000-0000-4000-8000-000000000001' then 'Export Organizer'
    when 'e2000000-0000-4000-8000-000000000002' then 'Export Helper'
    when 'e3000000-0000-4000-8000-000000000003' then 'Export Member'
    when 'e4000000-0000-4000-8000-000000000004' then 'Export Admin'
    when 'e5000000-0000-4000-8000-000000000005' then 'Export Guardian'
    else 'Export Outsider'
  end,
  sot_gamertag = case id
    when 'e3000000-0000-4000-8000-000000000003' then 'E3TAG'
    else 'EX ' || right(replace(id::text, '-', ''), 8)
  end,
  discord_id = case
    when id = 'e3000000-0000-4000-8000-000000000003' then '12345678901234567'
    else discord_id
  end
where id in (select id from auth.users where email like 'export-%@example.test');

insert into public.user_roles (user_id, role) values
  ('e4000000-0000-4000-8000-000000000004', 'admin'),
  ('e5000000-0000-4000-8000-000000000005', 'owner');

insert into public.events (
  id, title, slug, created_by, starts_at, registration_closes_at, registration_format,
  status, review_status
) values (
  'f1000000-0000-4000-8000-000000000001', 'Export Event', 'export-event',
  'e1000000-0000-4000-8000-000000000001', now() + interval '2 days', now() + interval '1 day', 'solo',
  'published', 'approved'
);

-- Every new event starts pending and draft; publish it as the service role
-- so the registration guard can exercise the export path.
set local request.jwt.claims = '{"role":"service_role"}';
update public.events
set status = 'published', review_status = 'approved'
where id = 'f1000000-0000-4000-8000-000000000001';

insert into public.event_registrations (event_id, user_id, status)
values ('f1000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000003', 'registered');

set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}';
insert into public.event_helpers (event_id, user_id, permissions, status)
values (
  'f1000000-0000-4000-8000-000000000001',
  'e2000000-0000-4000-8000-000000000002',
  array['manage_registrations']::public.event_helper_permission[],
  'active'
);
reset role;

-- Organizer sees roster and verified contact details.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(
  public.get_event_export_bundle('f1000000-0000-4000-8000-000000000001')->'rows'->0->>'sot_gamertag',
  'E3TAG',
  'organizer export rows include the gamertag'
);
select is(
  public.get_event_export_bundle('f1000000-0000-4000-8000-000000000001')->'contacts'->0->>'email',
  'export-member@example.test',
  'organizer export includes the verified contact email'
);
select is(
  public.get_event_export_bundle('f1000000-0000-4000-8000-000000000001')->'contacts'->0->>'discord_username',
  'member_discord',
  'organizer export includes the Discord username'
);
select is(
  (select array_agg(distinct key order by key)
   from jsonb_object_keys(public.get_event_export_bundle('f1000000-0000-4000-8000-000000000001')->'rows'->0) key),
  array['checked_in_at', 'crew_name', 'crew_role', 'display_name', 'entry_type', 'registered_at', 'sot_gamertag', 'status', 'waitlist_position'],
  'normal roster rows contain no email, Discord ID, or private contact fields'
);
reset role;

-- Helper sees the roster but never gets contact details.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e2000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is(
  jsonb_array_length(public.get_event_export_bundle('f1000000-0000-4000-8000-000000000001')->'contacts'),
  0,
  'helper export contains no contact rows'
);
select is(
  public.get_event_export_bundle('f1000000-0000-4000-8000-000000000001')->>'contacts_allowed',
  'false',
  'helper export records that contacts were withheld'
);
select lives_ok(
  $$select public.log_admin_action('event_roster_exported', 'event', 'f1000000-0000-4000-8000-000000000001', '{"format":"xlsx"}')$$,
  'a helper can record an authorized roster export'
);
reset role;

select is(
  (select count(*) from public.audit_log
   where action = 'event_roster_exported'
     and actor_id = 'e2000000-0000-4000-8000-000000000002'),
  1::bigint,
  'the helper export audit row is durable'
);

-- Outsiders cannot export.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e6000000-0000-4000-8000-000000000006","role":"authenticated"}';
select throws_ok(
  $$select public.get_event_export_bundle('f1000000-0000-4000-8000-000000000001')$$,
  'P0001', 'registration management permission required',
  'an outsider cannot export an event roster'
);
reset role;

-- Staff search covers gamertag and returns only minimal identity/role data.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4000000-0000-4000-8000-000000000004","role":"authenticated"}';
select is(
  (select count(*) from public.search_people_for_roles('E3TAG', 25)),
  1::bigint,
  'Staff can find a Pirate by gamertag'
);
select ok(
  (select count(*) from public.search_people_for_roles('', 50)) >= 1,
  'an empty people query browses the first page'
);
select is(
  (select array_agg(distinct key order by key)
   from public.search_people_for_roles('E3TAG', 25) p,
        lateral jsonb_object_keys(to_jsonb(p)) key),
  array['avatar_url', 'discord_username', 'display_name', 'has_discord', 'id', 'roles', 'sot_gamertag'],
  'people search omits email, Discord ID, and private profile fields'
);
select is(
  (select count(*) from public.search_people_for_roles('12345678901234567', 25)),
  0::bigint,
  'Staff cannot find a Pirate by exact Discord ID'
);
reset role;

-- The Guardian may search by exact Discord ID, but the ID is never returned.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e5000000-0000-4000-8000-000000000005","role":"authenticated"}';
select is(
  (select count(*) from public.search_people_for_roles('12345678901234567', 25)),
  1::bigint,
  'a Guardian can find a Pirate by exact Discord ID'
);
reset role;

select * from finish();
rollback;
