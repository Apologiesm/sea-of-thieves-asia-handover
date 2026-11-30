-- Self-service registration audit: created, withdrawn, reinstated. Everything
-- rolls back.
begin;

create extension if not exists pgtap;

select plan(7);

insert into auth.users (id, email, raw_user_meta_data) values
  ('c6000000-0000-4000-8000-000000000001', 'self-audit-organizer@example.test',
   '{"provider_id":"self-audit-organizer","user_name":"Self Audit Organizer"}'),
  ('c7000000-0000-4000-8000-000000000002', 'self-audit-member@example.test',
   '{"provider_id":"self-audit-member","user_name":"Self Audit Member"}'),
  ('c8000000-0000-4000-8000-000000000003', 'self-audit-staff@example.test',
   '{"provider_id":"self-audit-staff","user_name":"Self Audit Staff"}');

insert into public.user_roles (user_id, role) values
  ('c8000000-0000-4000-8000-000000000003', 'admin');

-- Phase 4A: every fixture participant has a valid gamertag.
update public.profiles
set sot_gamertag = 'SA ' || right(replace(id::text, '-', ''), 8)
where sot_gamertag is null;

insert into public.events (
  id, title, slug, created_by, max_attendees, registration_closes_at
) values (
  'd8000000-0000-4000-8000-000000000001', 'Self audit event', 'self-audit-event',
  'c6000000-0000-4000-8000-000000000001', 10, now() + interval '1 day'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"c8000000-0000-4000-8000-000000000003","role":"authenticated"}';
update public.events
set review_status = 'approved', status = 'published'
where id = 'd8000000-0000-4000-8000-000000000001';
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"c7000000-0000-4000-8000-000000000002","role":"authenticated"}';
insert into public.event_registrations (event_id, user_id)
values ('d8000000-0000-4000-8000-000000000001', 'c7000000-0000-4000-8000-000000000002');
reset role;

select ok(
  exists (
    select 1 from public.audit_log
    where action = 'event_registration_created'
      and target_ref = 'd8000000-0000-4000-8000-000000000001:c7000000-0000-4000-8000-000000000002'
      and actor_id = 'c7000000-0000-4000-8000-000000000002'
      and metadata ->> 'actor_role' = 'member'
      and before is null
      and after = '{"status":"registered"}'::jsonb
  ),
  'self-registration writes a member created audit row'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"c7000000-0000-4000-8000-000000000002","role":"authenticated"}';
update public.event_registrations
set status = 'cancelled'
where event_id = 'd8000000-0000-4000-8000-000000000001'
  and user_id = 'c7000000-0000-4000-8000-000000000002';
reset role;

select ok(
  exists (
    select 1 from public.audit_log
    where action = 'event_registration_withdrawn'
      and target_ref = 'd8000000-0000-4000-8000-000000000001:c7000000-0000-4000-8000-000000000002'
      and actor_id = 'c7000000-0000-4000-8000-000000000002'
      and metadata ->> 'actor_role' = 'member'
      and before = '{"status":"registered"}'::jsonb
      and after = '{"status":"cancelled"}'::jsonb
  ),
  'self-withdrawal writes a member withdrawn audit row'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"c7000000-0000-4000-8000-000000000002","role":"authenticated"}';
update public.event_registrations
set status = 'registered'
where event_id = 'd8000000-0000-4000-8000-000000000001'
  and user_id = 'c7000000-0000-4000-8000-000000000002';
reset role;

select ok(
  exists (
    select 1 from public.audit_log
    where action = 'event_registration_reinstated'
      and target_ref = 'd8000000-0000-4000-8000-000000000001:c7000000-0000-4000-8000-000000000002'
      and actor_id = 'c7000000-0000-4000-8000-000000000002'
      and metadata ->> 'actor_role' = 'member'
      and before = '{"status":"cancelled"}'::jsonb
      and after = '{"status":"registered"}'::jsonb
  ),
  'self-reinstatement writes a member reinstated audit row'
);

select is(
  (select count(*) from public.audit_log
   where action in (
     'event_registration_created',
     'event_registration_withdrawn',
     'event_registration_reinstated'
   )
     and target_ref = 'd8000000-0000-4000-8000-000000000001:c7000000-0000-4000-8000-000000000002'),
  3::bigint,
  'one member audit row is written per committed state transition'
);

select is(
  (select count(*) from public.audit_log
   where action = 'event_registration_status_corrected'
     and target_ref = 'd8000000-0000-4000-8000-000000000001:c7000000-0000-4000-8000-000000000002'),
  0::bigint,
  'member changes do not masquerade as organizer or Staff corrections'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"c6000000-0000-4000-8000-000000000001","role":"authenticated"}';
insert into public.event_registrations (event_id, user_id)
values ('d8000000-0000-4000-8000-000000000001', 'c6000000-0000-4000-8000-000000000001');
reset role;

select ok(
  (select count(*) from public.audit_log
   where action = 'event_registration_created'
     and target_ref = 'd8000000-0000-4000-8000-000000000001:c6000000-0000-4000-8000-000000000001') = 1
  and (select metadata ->> 'actor_role' from public.audit_log
       where action = 'event_registration_created'
         and target_ref = 'd8000000-0000-4000-8000-000000000001:c6000000-0000-4000-8000-000000000001'
       limit 1) = 'organizer',
  'organizer self-registration writes exactly one created row as organizer'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"c6000000-0000-4000-8000-000000000001","role":"authenticated"}';
update public.event_registrations
set status = 'cancelled'
where event_id = 'd8000000-0000-4000-8000-000000000001'
  and user_id = 'c6000000-0000-4000-8000-000000000001';
reset role;

select ok(
  (select count(*) from public.audit_log
   where action = 'event_registration_status_corrected'
     and target_ref = 'd8000000-0000-4000-8000-000000000001:c6000000-0000-4000-8000-000000000001') = 1
  and (select count(*) from public.audit_log
       where action in ('event_registration_withdrawn', 'event_registration_reinstated')
         and target_ref = 'd8000000-0000-4000-8000-000000000001:c6000000-0000-4000-8000-000000000001') = 0,
  'organizer self-correction writes one corrected row and no member row'
);

select * from finish();
rollback;
