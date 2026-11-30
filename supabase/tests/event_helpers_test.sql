-- Phase 2 event helpers: one-time invitations, delegated manager limits,
-- immediate revocation, and the creator self-approval guard. Rolls back.
begin;

create extension if not exists pgtap;

select plan(26);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a1000000-0000-4000-8000-000000000001', 'helper-org@example.test',
   '{"provider_id":"helper-org","user_name":"Helper Organizer"}'),
  ('a1000000-0000-4000-8000-000000000002', 'helper-one@example.test',
   '{"provider_id":"helper-one","user_name":"Helper One"}'),
  ('a1000000-0000-4000-8000-000000000003', 'helper-manager@example.test',
   '{"provider_id":"helper-manager","user_name":"Helper Manager"}'),
  ('a1000000-0000-4000-8000-000000000004', 'helper-manager-two@example.test',
   '{"provider_id":"helper-manager-two","user_name":"Helper Manager Two"}'),
  ('a1000000-0000-4000-8000-000000000005', 'helper-admin-creator@example.test',
   '{"provider_id":"helper-admin-creator","user_name":"Admin Creator"}'),
  ('a1000000-0000-4000-8000-000000000006', 'helper-admin-reviewer@example.test',
   '{"provider_id":"helper-admin-reviewer","user_name":"Admin Reviewer"}');

insert into public.user_roles (user_id, role) values
  ('a1000000-0000-4000-8000-000000000005', 'admin'),
  ('a1000000-0000-4000-8000-000000000006', 'admin');

insert into public.events (id, title, slug, created_by) values
  ('b1000000-0000-4000-8000-000000000001', 'Helper test event', 'helper-test-event',
   'a1000000-0000-4000-8000-000000000001'),
  ('b1000000-0000-4000-8000-000000000002', 'Admin self-review event', 'admin-self-review-event',
   'a1000000-0000-4000-8000-000000000005');

-- The organizer creates a one-time invitation. Only a hash is stored.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select isnt(
  public.create_event_helper_invite(
    'b1000000-0000-4000-8000-000000000001', repeat('a', 64),
    array['manage_registrations']::public.event_helper_permission[],
    now() + interval '1 day'
  ), null, 'organizer can create a one-time helper invitation'
);
reset role;

select ok(
  not exists (
    select 1 from public.audit_log
    where action = 'event_helper_invitation_created'
      and (coalesce(metadata::text, '') like '%' || repeat('a', 64) || '%'
           or coalesce(before::text, '') like '%' || repeat('a', 64) || '%'
           or coalesce(after::text, '') like '%' || repeat('a', 64) || '%')
  ),
  'invitation audit rows never contain the token or its hash'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is(
  (select state from public.get_event_helper_invite_preview(repeat('a', 64))),
  'active',
  'a signed-in invitee can preview an active invitation'
);
select is(
  public.accept_event_helper_invite(repeat('a', 64)),
  'b1000000-0000-4000-8000-000000000001'::uuid,
  'accepting the invitation returns the assigned event'
);
reset role;

select ok(
  exists (
    select 1 from public.event_helpers
    where event_id = 'b1000000-0000-4000-8000-000000000001'
      and user_id = 'a1000000-0000-4000-8000-000000000002'
      and status = 'active'
      and permissions = array['manage_registrations']::public.event_helper_permission[]
  ),
  'acceptance creates an active helper with exactly the invited permissions'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000002","role":"authenticated"}';
select ok(
  public.has_event_permission(
    'b1000000-0000-4000-8000-000000000001', 'manage_registrations'
  ),
  'the helper receives only the delegated event permission'
);
select throws_ok(
  $$select public.accept_event_helper_invite(repeat('a', 64))$$,
  'P0001',
  'invitation has already been used',
  'a one-time invitation cannot be accepted twice'
);
reset role;

-- The organizer can create a helper manager, but that manager cannot
-- create another manager or grant permissions they do not hold.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select isnt(
  public.create_event_helper_invite(
    'b1000000-0000-4000-8000-000000000001', repeat('b', 64),
    array['manage_registrations', 'manage_helpers']::public.event_helper_permission[],
    now() + interval '1 day'
  ), null, 'organizer can invite a helper manager'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000003","role":"authenticated"}';
select is(
  public.accept_event_helper_invite(repeat('b', 64)),
  'b1000000-0000-4000-8000-000000000001'::uuid,
  'the invited manager can accept'
);
select throws_ok(
  $$select public.create_event_helper_invite(
      'b1000000-0000-4000-8000-000000000001', repeat('e', 64),
      array['manage_helpers']::public.event_helper_permission[],
      now() + interval '1 day')$$,
  'P0001',
  'invitation permissions exceed the inviter permissions',
  'a delegated manager cannot invite another helper manager'
);
select throws_ok(
  $$select public.create_event_helper_invite(
      'b1000000-0000-4000-8000-000000000001', repeat('f', 64),
      array['manage_announcements']::public.event_helper_permission[],
      now() + interval '1 day')$$,
  'P0001',
  'invitation permissions exceed the inviter permissions',
  'a delegated manager cannot grant a permission they do not hold'
);
reset role;

-- A second manager lets us prove managers cannot change each other.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select isnt(
  public.create_event_helper_invite(
    'b1000000-0000-4000-8000-000000000001', repeat('c', 64),
    array['manage_registrations', 'manage_helpers']::public.event_helper_permission[],
    now() + interval '1 day'
  ), null, 'organizer can invite a second helper manager'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000004","role":"authenticated"}';
select is(
  public.accept_event_helper_invite(repeat('c', 64)),
  'b1000000-0000-4000-8000-000000000001'::uuid,
  'the second manager can accept'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000003","role":"authenticated"}';
select throws_ok(
  $$update public.event_helpers set status = 'revoked'
    where event_id = 'b1000000-0000-4000-8000-000000000001'
      and user_id = 'a1000000-0000-4000-8000-000000000004'$$,
  'P0001',
  'a helper manager cannot change another manager',
  'a manager cannot remove another manager'
);
select throws_ok(
  $$update public.event_helpers set status = 'revoked'
    where event_id = 'b1000000-0000-4000-8000-000000000001'
      and user_id = 'a1000000-0000-4000-8000-000000000003'$$,
  'P0001',
  'a helper manager cannot change their own assignment',
  'a manager cannot change their own assignment'
);
reset role;

-- The creator cannot accept a helper invitation for their own event.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select public.create_event_helper_invite(
  'b1000000-0000-4000-8000-000000000001', repeat('d', 64),
  array['manage_registrations']::public.event_helper_permission[],
  now() + interval '1 day'
);
select throws_ok(
  $$select public.accept_event_helper_invite(repeat('d', 64))$$,
  'P0001',
  'the event creator already manages this event',
  'the event creator cannot be added as a helper'
);
reset role;

-- Audit failure must roll back the helper mutation, not silently continue.
create or replace function public.test_fail_helper_audit()
returns trigger
language plpgsql
as $$
begin
  raise exception 'simulated audit failure';
end;
$$;
create trigger zz_test_fail_helper_audit
  before insert on public.audit_log
  for each row
  when (new.action = 'event_helper_removed')
  execute function public.test_fail_helper_audit();

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_ok(
  $$update public.event_helpers set status = 'revoked'
    where event_id = 'b1000000-0000-4000-8000-000000000001'
      and user_id = 'a1000000-0000-4000-8000-000000000002'$$,
  'P0001',
  'simulated audit failure',
  'a failed audit insert aborts the helper change'
);
reset role;

select is(
  (select status::text from public.event_helpers
   where event_id = 'b1000000-0000-4000-8000-000000000001'
     and user_id = 'a1000000-0000-4000-8000-000000000002'),
  'active',
  'the helper stays active after the failed audit'
);

drop trigger zz_test_fail_helper_audit on public.audit_log;
drop function public.test_fail_helper_audit();

-- Revocation is immediate.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select lives_ok(
  $$update public.event_helpers set status = 'revoked'
    where event_id = 'b1000000-0000-4000-8000-000000000001'
      and user_id = 'a1000000-0000-4000-8000-000000000002'$$,
  'the organizer can revoke a helper immediately'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is(
  (select count(*) from public.events
   where id = 'b1000000-0000-4000-8000-000000000001'),
  0::bigint,
  'a revoked helper immediately loses event visibility'
);
select ok(
  not public.has_event_permission(
    'b1000000-0000-4000-8000-000000000001', 'manage_registrations'
  ),
  'a revoked helper immediately loses event permissions'
);
reset role;

select ok(
  exists (
    select 1 from public.audit_log
    where action = 'event_helper_accepted'
      and actor_id = 'a1000000-0000-4000-8000-000000000002'
      and metadata ->> 'actor_role' = 'helper'
  ),
  'helper acceptance is audited with the helper identity and role'
);
select ok(
  exists (
    select 1 from public.audit_log
    where action = 'event_helper_removed'
      and actor_id = 'a1000000-0000-4000-8000-000000000001'
      and metadata ->> 'actor_role' = 'organizer'
      and target_ref = 'b1000000-0000-4000-8000-000000000001:a1000000-0000-4000-8000-000000000002'
  ),
  'helper revocation is audited with the organizer identity and role'
);

-- The creator identity blocks self-review even for an admin account.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000005","role":"authenticated"}';
select throws_ok(
  $$update public.events
    set review_status = 'approved', status = 'published'
    where id = 'b1000000-0000-4000-8000-000000000002'$$,
  'P0001',
  'event creators cannot approve or reject their own event',
  'an admin who created an event cannot approve it'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000006","role":"authenticated"}';
select lives_ok(
  $$update public.events
    set review_status = 'approved', status = 'published'
    where id = 'b1000000-0000-4000-8000-000000000002'$$,
  'a different admin can still approve the submission'
);
reset role;

select is(
  (select review_status::text from public.events
   where id = 'b1000000-0000-4000-8000-000000000002'),
  'approved',
  'the other admin approval is persisted'
);

select * from finish();
rollback;
