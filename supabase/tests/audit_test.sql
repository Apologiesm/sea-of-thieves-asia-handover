-- Audit authorization, durable trigger data, and failure behavior.
begin;

create extension if not exists pgtap;

select plan(12);

-- Fixed IDs keep the assertions readable. Everything rolls back.
insert into auth.users (id, email, raw_user_meta_data) values
  ('a1000000-0000-4000-8000-000000000001', 'audit-partner@example.test',
   '{"provider_id":"audit-partner","user_name":"Audit Partner"}'),
  ('a2000000-0000-4000-8000-000000000002', 'audit-other@example.test',
   '{"provider_id":"audit-other","user_name":"Audit Other"}'),
  ('a3000000-0000-4000-8000-000000000003', 'audit-staff@example.test',
   '{"provider_id":"audit-staff","user_name":"Audit Staff"}'),
  ('a4000000-0000-4000-8000-000000000004', 'audit-guardian@example.test',
   '{"provider_id":"audit-guardian","user_name":"Audit Guardian"}'),
  ('a5000000-0000-4000-8000-000000000005', 'audit-member@example.test',
   '{"provider_id":"audit-member","user_name":"Audit Member"}');

insert into public.user_roles (user_id, role) values
  ('a1000000-0000-4000-8000-000000000001', 'moderator'),
  ('a3000000-0000-4000-8000-000000000003', 'admin'),
  ('a4000000-0000-4000-8000-000000000004', 'owner');

insert into public.events (id, title, slug, created_by) values
  ('e1000000-0000-4000-8000-000000000001', 'Partner event', 'audit-partner-event',
   'a1000000-0000-4000-8000-000000000001'),
  ('e2000000-0000-4000-8000-000000000002', 'Other event', 'audit-other-event',
   'a2000000-0000-4000-8000-000000000002'),
  ('e3000000-0000-4000-8000-000000000003', 'Diff event', 'audit-diff-event',
   'a2000000-0000-4000-8000-000000000002');

select ok(
  (
    select before is null and after ->> 'title' = 'Partner event'
    from public.audit_log
    where action = 'event_created'
      and target_id = 'e1000000-0000-4000-8000-000000000001'
    order by created_at desc
    limit 1
  ),
  'event insert stores content in after and null before'
);

-- A. Partner acts on their own event.
set local request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}';
select public.log_admin_action(
  'event_updated', 'event', 'e1000000-0000-4000-8000-000000000001', '{}'::jsonb
);
select ok(
  exists (
    select 1 from public.audit_log
    where action = 'event_updated'
      and actor_id = 'a1000000-0000-4000-8000-000000000001'
      and target_id = 'e1000000-0000-4000-8000-000000000001'
  ),
  'Partner can audit their own event'
);

-- B. Partner cannot act on another user's event.
select throws_ok(
  $$select public.log_admin_action('event_updated', 'event', 'e2000000-0000-4000-8000-000000000002', '{}'::jsonb)$$,
  'P0001',
  'audit target not owned',
  'Partner cannot audit another user''s event'
);
select is(
  (select count(*) from public.audit_log
   where action = 'event_updated'
     and target_id = 'e2000000-0000-4000-8000-000000000002'),
  0::bigint,
  'rejected Partner action writes no audit row'
);

-- C. Staff and Guardian still bypass the Partner ownership rule.
set local request.jwt.claims = '{"sub":"a3000000-0000-4000-8000-000000000003","role":"authenticated"}';
select public.log_admin_action(
  'event_updated', 'event', 'e2000000-0000-4000-8000-000000000002', '{}'::jsonb
);
select ok(
  exists (
    select 1 from public.audit_log
    where action = 'event_updated'
      and actor_id = 'a3000000-0000-4000-8000-000000000003'
      and target_id = 'e2000000-0000-4000-8000-000000000002'
  ),
  'Staff can audit any event'
);

set local request.jwt.claims = '{"sub":"a4000000-0000-4000-8000-000000000004","role":"authenticated"}';
select public.log_admin_action(
  'event_updated', 'event', 'e2000000-0000-4000-8000-000000000002', '{}'::jsonb
);
select ok(
  exists (
    select 1 from public.audit_log
    where action = 'event_updated'
      and actor_id = 'a4000000-0000-4000-8000-000000000004'
      and target_id = 'e2000000-0000-4000-8000-000000000002'
  ),
  'Guardian can audit any event'
);

-- D. An event update records only the fields that changed.
set local request.jwt.claims = '{"sub":"a3000000-0000-4000-8000-000000000003","role":"authenticated"}';
update public.events
set review_status = 'approved'
where id = 'e3000000-0000-4000-8000-000000000003';
delete from public.audit_log
where action = 'event_updated'
  and target_id = 'e3000000-0000-4000-8000-000000000003';
update public.events
set status = 'published'
where id = 'e3000000-0000-4000-8000-000000000003';
select is(
  (select before from public.audit_log
   where action = 'event_updated'
     and target_id = 'e3000000-0000-4000-8000-000000000003'
   order by created_at desc limit 1),
  '{"status":"draft"}'::jsonb,
  'event update stores the previous status only'
);
select is(
  (select after from public.audit_log
   where action = 'event_updated'
     and target_id = 'e3000000-0000-4000-8000-000000000003'
   order by created_at desc limit 1),
  '{"status":"published"}'::jsonb,
  'event update stores the new status only'
);

-- E. An unauthorized caller gets an error, not a silent success.
set local request.jwt.claims = '{"sub":"a5000000-0000-4000-8000-000000000005","role":"authenticated"}';
select throws_ok(
  $$select public.log_admin_action('event_updated', 'event', 'e2000000-0000-4000-8000-000000000002', '{}'::jsonb)$$,
  'P0001',
  'audit authorization required',
  'unauthorized caller receives an error'
);
select is(
  (select count(*) from public.audit_log
   where action = 'event_updated'
     and actor_id = 'a5000000-0000-4000-8000-000000000005'),
  0::bigint,
  'failed authorization writes no audit row'
);

-- This is the assertion that would have caught audit_log_master_admin_all.
select ok(
  (
    select count(*) = 0
    from pg_policy p
    where p.polrelid = 'public.audit_log'::regclass
      and p.polcmd in ('a', 'w', 'd', '*')
      and (
        0::oid = any(p.polroles)
        or 'anon'::regrole::oid = any(p.polroles)
        or 'authenticated'::regrole::oid = any(p.polroles)
      )
  )
  and not has_table_privilege('anon', 'public.audit_log', 'INSERT')
  and not has_table_privilege('anon', 'public.audit_log', 'UPDATE')
  and not has_table_privilege('anon', 'public.audit_log', 'DELETE')
  and not has_table_privilege('authenticated', 'public.audit_log', 'INSERT')
  and not has_table_privilege('authenticated', 'public.audit_log', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.audit_log', 'DELETE')
  and not has_table_privilege('anon', 'public.audit_log', 'TRUNCATE')
  and not has_table_privilege('authenticated', 'public.audit_log', 'TRUNCATE'),
  'no anon or authenticated write policy or privilege on audit_log'
);

delete from public.events where id = 'e1000000-0000-4000-8000-000000000001';
select ok(
  (
    select before ->> 'title' = 'Partner event' and after is null
    from public.audit_log
    where action = 'event_deleted'
      and target_id = 'e1000000-0000-4000-8000-000000000001'
    order by created_at desc
    limit 1
  ),
  'event delete stores content in before and null after'
);

select * from finish();
rollback;
