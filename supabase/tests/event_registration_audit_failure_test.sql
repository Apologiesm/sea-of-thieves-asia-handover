-- Registration audit failure: a failed audit insert must roll back the
-- registration correction. This runs in a transaction and rolls back.
begin;

create extension if not exists pgtap;

select plan(3);

insert into auth.users (id, email, raw_user_meta_data) values
  ('e3000000-0000-4000-8000-000000000001', 'reg-audit-org@example.test',
   '{"provider_id":"reg-audit-org","user_name":"Reg Audit Organizer"}'),
  ('e3000000-0000-4000-8000-000000000002', 'reg-audit-helper@example.test',
   '{"provider_id":"reg-audit-helper","user_name":"Reg Audit Helper"}'),
  ('e3000000-0000-4000-8000-000000000003', 'reg-audit-member@example.test',
   '{"provider_id":"reg-audit-member","user_name":"Reg Audit Member"}'),
  ('e3000000-0000-4000-8000-000000000004', 'reg-audit-staff@example.test',
   '{"provider_id":"reg-audit-staff","user_name":"Reg Audit Staff"}');

insert into public.user_roles (user_id, role) values
  ('e3000000-0000-4000-8000-000000000004', 'admin');

-- Phase 4A: every fixture participant has a valid gamertag.
update public.profiles
set sot_gamertag = 'AF ' || right(replace(id::text, '-', ''), 8)
where sot_gamertag is null;

insert into public.events (id, title, slug, created_by, registration_closes_at) values
  ('f3000000-0000-4000-8000-000000000001', 'Registration audit failure event',
   'registration-audit-failure-event', 'e3000000-0000-4000-8000-000000000001',
   now() + interval '1 day');

set local role authenticated;
set local request.jwt.claims = '{"sub":"e3000000-0000-4000-8000-000000000004","role":"authenticated"}';
update public.events set review_status = 'approved', status = 'published'
  where id = 'f3000000-0000-4000-8000-000000000001';
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"e3000000-0000-4000-8000-000000000003","role":"authenticated"}';
insert into public.event_registrations (event_id, user_id, status)
  values ('f3000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000003', 'registered');
reset role;

update public.events set registration_closes_at = now() - interval '1 minute'
  where id = 'f3000000-0000-4000-8000-000000000001';

set local role authenticated;
set local request.jwt.claims = '{"sub":"e3000000-0000-4000-8000-000000000001","role":"authenticated"}';
select public.create_event_helper_invite(
  'f3000000-0000-4000-8000-000000000001', repeat('4', 64),
  array['manage_registrations']::public.event_helper_permission[],
  now() + interval '1 day');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"e3000000-0000-4000-8000-000000000002","role":"authenticated"}';
select public.accept_event_helper_invite(repeat('4', 64));
reset role;

create or replace function public.test_fail_registration_audit()
returns trigger
language plpgsql
as $$
begin
  raise exception 'simulated registration audit failure';
end;
$$;

create trigger zz_test_fail_registration_audit
  before insert on public.audit_log
  for each row
  when (new.action = 'event_registration_status_corrected')
  execute function public.test_fail_registration_audit();

set local role authenticated;
set local request.jwt.claims = '{"sub":"e3000000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok(
  $$update public.event_registrations set status = 'cancelled'
    where event_id = 'f3000000-0000-4000-8000-000000000001'
      and user_id = 'e3000000-0000-4000-8000-000000000003'$$,
  'P0001',
  'simulated registration audit failure',
  'a failed registration audit aborts the status update'
);
reset role;

select is(
  (select status::text from public.event_registrations
   where event_id = 'f3000000-0000-4000-8000-000000000001'
     and user_id = 'e3000000-0000-4000-8000-000000000003'),
  'registered',
  'the registration stays registered after the failed audit'
);

select is(
  (select count(*) from public.audit_log
   where action = 'event_registration_status_corrected'
     and target_ref = 'f3000000-0000-4000-8000-000000000001:e3000000-0000-4000-8000-000000000003'),
  0::bigint,
  'no correction audit row is committed when the audit insert fails'
);

drop trigger zz_test_fail_registration_audit on public.audit_log;
drop function public.test_fail_registration_audit();

select * from finish();
rollback;
