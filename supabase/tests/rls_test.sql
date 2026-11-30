-- Run with: supabase db test
begin;

create extension if not exists pgtap;

select plan(9);

select ok(
  (
    select bool_and(c.relrowsecurity)
    from pg_class c
    where c.relnamespace = 'public'::regnamespace
      and c.relkind = 'r'
      and c.relname in (
        'profiles', 'user_roles', 'events', 'event_rsvps', 'guides',
        'announcements', 'gallery_items', 'crew_listings',
        'crew_applications', 'reports', 'moderation_actions',
        'audit_log', 'user_consents'
      )
  ),
  'row level security is enabled on every application table'
);

select ok(
  (
    select count(*) = 0
    from pg_class c
    where c.relnamespace = 'public'::regnamespace
      and c.relkind = 'r'
      and c.relname in (
        'profiles', 'user_roles', 'events', 'event_rsvps', 'guides',
        'announcements', 'gallery_items', 'crew_listings',
        'crew_applications', 'reports', 'moderation_actions',
        'audit_log', 'user_consents'
      )
      and not c.relrowsecurity
  ),
  'no application table lacks row level security'
);

select ok(
  exists (
    select 1 from pg_policy p
    join pg_class c on c.oid = p.polrelid
    where c.oid = 'public.events'::regclass
      and p.polname = 'events_insert_member_pending'
      and p.polcmd = 'a'
  ),
  'signed-in members can submit events through the pending-only policy'
);

select ok(
  exists (
    select 1 from pg_policy p
    join pg_class c on c.oid = p.polrelid
    where c.oid = 'public.events'::regclass
      and p.polname = 'events_select_reviewed_or_authorized'
  ),
  'event visibility is limited by the review-aware policy'
);

select ok(
  exists (
    select 1 from pg_trigger
    where tgrelid = 'public.events'::regclass
      and tgname = 'events_guard_review_status'
      and not tgisinternal
  ),
  'event review and publication are protected by a database trigger'
);

select ok(
  exists (
    select 1 from pg_policy p
    join pg_class c on c.oid = p.polrelid
    where c.oid = 'public.events'::regclass
      and p.polname = 'events_admin_all'
      and p.polcmd = '*'
  ),
  'only admins receive the broad event moderation policy'
);

select ok(
  not exists (
    select 1 from pg_policy p
    join pg_class c on c.oid = p.polrelid
    where c.oid = 'public.events'::regclass
      and p.polname = 'events_master_admin_all'
  ),
  'the legacy moderator-wide master policy is removed from events'
);

select ok(
  exists (
    select 1 from pg_policy p
    join pg_class c on c.oid = p.polrelid
    where c.oid = 'public.announcements'::regclass
      and p.polname = 'announcements_delete_author'
      and p.polcmd = 'd'
  )
  and not exists (
    select 1 from pg_policy p
    join pg_class c on c.oid = p.polrelid
    where c.oid = 'public.announcements'::regclass
      and p.polname = 'announcements_master_admin_all'
  ),
  'announcement deletion is author-scoped for Partners and not bypassed by Master Control'
);

select ok(
  not exists (
    select 1
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    where c.oid = 'public.announcements'::regclass
      and p.polname = 'announcements_master_admin_all'
  ),
  'Master Control does not retain a broad announcement policy that bypasses author-only deletes'
);

select * from finish();

rollback;
