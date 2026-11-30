-- Registration confirmations and reminders are in-app notifications. The table
-- deliberately stores only a display name-free message and an internal event
-- link; email addresses, Discord IDs, and private profile fields never enter it.
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  event_id uuid references public.events(id) on delete cascade,
  kind text not null check (kind in (
    'registration_confirmed',
    'registration_cancelled',
    'waitlist_joined',
    'waitlist_promoted',
    'crew_confirmed',
    'crew_waitlisted',
    'crew_promoted',
    'deadline_reminder',
    'event_start_reminder'
  )),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 500),
  href text check (href is null or href ~ '^/'),
  dedupe_key text not null unique,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

create index if not exists notifications_user_unread_idx
  on public.notifications (user_id, created_at desc)
  where read_at is null;

alter table public.notifications enable row level security;

drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on table public.notifications from public;
revoke all on table public.notifications from anon, authenticated;
grant select, update on table public.notifications to authenticated;
grant all on table public.notifications to service_role;

-- An authenticated user may mark a notification read, but cannot rewrite its
-- recipient, title, body, or link. Notification writers use the service role or
-- the security-definer triggers below.
create or replace function public.guard_notification_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;

  if new.user_id is distinct from old.user_id
     or new.event_id is distinct from old.event_id
     or new.kind is distinct from old.kind
     or new.title is distinct from old.title
     or new.body is distinct from old.body
     or new.href is distinct from old.href
     or new.dedupe_key is distinct from old.dedupe_key
     or new.created_at is distinct from old.created_at then
    raise exception 'only the read state of a notification can be changed';
  end if;

  return new;
end;
$function$;

drop trigger if exists notifications_guard_update on public.notifications;
create trigger notifications_guard_update
  before update on public.notifications
  for each row execute function public.guard_notification_update();

-- Solo registration confirmation, waitlist state, and cancellation receipt.
create or replace function public.notify_event_registration_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_event_title text;
  v_kind text;
  v_title text;
  v_body text;
  v_dedupe text;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return null;
  end if;

  select e.title into v_event_title
  from public.events e
  where e.id = new.event_id;

  if v_event_title is null then
    return null;
  end if;

  if new.status = 'registered'::public.registration_status then
    if tg_op = 'UPDATE' and old.status = 'waitlisted'::public.registration_status then
      v_kind := 'waitlist_promoted';
      v_title := 'Waitlist spot confirmed';
      v_body := format('A spot opened for %s. You are now registered.', v_event_title);
      v_dedupe := 'registration:promoted:' || new.event_id::text || ':' || new.user_id::text;
    else
      v_kind := 'registration_confirmed';
      v_title := 'Registration confirmed';
      v_body := format('You are registered for %s. We will remind you before the event.', v_event_title);
      v_dedupe := 'registration:confirmed:' || new.event_id::text || ':' || new.user_id::text;
    end if;
  elsif new.status = 'waitlisted'::public.registration_status then
    v_kind := 'waitlist_joined';
    v_title := 'Added to the waitlist';
    v_body := format('%s is full. We will notify you if a spot opens.', v_event_title);
    v_dedupe := 'registration:waitlisted:' || new.event_id::text || ':' || new.user_id::text;
  elsif new.status = 'cancelled'::public.registration_status then
    v_kind := 'registration_cancelled';
    v_title := 'Registration cancelled';
    v_body := format('Your registration for %s was cancelled.', v_event_title);
    v_dedupe := 'registration:cancelled:' || new.event_id::text || ':' || new.user_id::text;
  else
    return null;
  end if;

  insert into public.notifications (
    user_id, event_id, kind, title, body, href, dedupe_key
  ) values (
    new.user_id, new.event_id, v_kind, v_title, v_body,
    '/events/' || new.event_id::text, v_dedupe
  )
  on conflict (dedupe_key) do nothing;

  return null;
end;
$function$;

drop trigger if exists event_registrations_notify_status on public.event_registrations;
create trigger event_registrations_notify_status
  after insert or update of status on public.event_registrations
  for each row execute function public.notify_event_registration_status();

-- Crew-level confirmation and waitlist state. Existing members are notified
-- when the whole crew is promoted; the membership trigger below covers members
-- added after the crew already exists.
create or replace function public.notify_event_crew_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_event_title text;
  v_kind text;
  v_title text;
  v_body text;
  v_key_prefix text;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return null;
  end if;

  if new.status not in (
    'registered'::public.registration_status,
    'waitlisted'::public.registration_status
  ) then
    return null;
  end if;

  select e.title into v_event_title
  from public.events e
  where e.id = new.event_id;

  if v_event_title is null then
    return null;
  end if;

  if new.status = 'registered'::public.registration_status then
    if tg_op = 'UPDATE' and old.status = 'waitlisted'::public.registration_status then
      v_kind := 'crew_promoted';
      v_title := 'Crew waitlist spot confirmed';
      v_body := format('A spot opened for %s. Your crew is now registered.', v_event_title);
      v_key_prefix := 'crew:promoted:';
    else
      v_kind := 'crew_confirmed';
      v_title := 'Crew registration confirmed';
      v_body := format('Your crew is registered for %s. We will remind you before the event.', v_event_title);
      v_key_prefix := 'crew:confirmed:';
    end if;
  else
    v_kind := 'crew_waitlisted';
    v_title := 'Crew added to the waitlist';
    v_body := format('%s is full. We will notify the crew if a spot opens.', v_event_title);
    v_key_prefix := 'crew:waitlisted:';
  end if;

  insert into public.notifications (
    user_id, event_id, kind, title, body, href, dedupe_key
  )
  select
    m.user_id,
    new.event_id,
    v_kind,
    v_title,
    v_body,
    '/events/' || new.event_id::text,
    v_key_prefix || new.id::text || ':' || m.user_id::text
  from public.event_crew_members m
  where m.crew_id = new.id
    and m.removed_at is null
  on conflict (dedupe_key) do nothing;

  return null;
end;
$function$;

drop trigger if exists event_crews_notify_status on public.event_crews;
create trigger event_crews_notify_status
  after insert or update of status on public.event_crews
  for each row execute function public.notify_event_crew_status();

create or replace function public.notify_event_crew_member()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_event_title text;
  v_crew_status public.registration_status;
  v_crew_name text;
  v_kind text;
  v_title text;
  v_body text;
  v_key_prefix text;
begin
  if new.removed_at is not null then
    return null;
  end if;

  if tg_op = 'UPDATE' and old.removed_at is null then
    return null;
  end if;

  select e.title, c.status, c.name
  into v_event_title, v_crew_status, v_crew_name
  from public.event_crews c
  join public.events e on e.id = c.event_id
  where c.id = new.crew_id;

  if v_event_title is null then
    return null;
  end if;

  if v_crew_status = 'registered'::public.registration_status then
    v_kind := 'crew_confirmed';
    v_title := 'Crew registration confirmed';
    v_body := format('You are on %s for %s. We will remind you before the event.', v_crew_name, v_event_title);
    v_key_prefix := 'crew:confirmed:';
  elsif v_crew_status = 'waitlisted'::public.registration_status then
    v_kind := 'crew_waitlisted';
    v_title := 'Crew added to the waitlist';
    v_body := format('You are on the waitlist with %s for %s.', v_crew_name, v_event_title);
    v_key_prefix := 'crew:waitlisted:';
  else
    return null;
  end if;

  insert into public.notifications (
    user_id, event_id, kind, title, body, href, dedupe_key
  ) values (
    new.user_id, new.event_id, v_kind, v_title, v_body,
    '/events/' || new.event_id::text,
    v_key_prefix || new.crew_id::text || ':' || new.user_id::text
  )
  on conflict (dedupe_key) do nothing;

  return null;
end;
$function$;

drop trigger if exists event_crew_members_notify_confirmation on public.event_crew_members;
create trigger event_crew_members_notify_confirmation
  after insert or update of removed_at on public.event_crew_members
  for each row execute function public.notify_event_crew_member();

-- Called by the daily cron route. The unique dedupe keys make the function
-- idempotent, so a retry or a more frequent scheduler cannot spam members.
create or replace function public.queue_event_reminders(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_count integer;
begin
  with recipients as (
    select
      r.user_id,
      e.id as event_id,
      'deadline_reminder'::text as kind,
      'Registration closes soon'::text as title,
      format('Registration for %s closes within 24 hours.', e.title)::text as body,
      '/events/' || e.id::text as href,
      'reminder:deadline:' || e.id::text || ':' || r.user_id::text as dedupe_key
    from public.events e
    join public.event_registrations r on r.event_id = e.id
    where e.status = 'published'::public.content_status
      and e.review_status = 'approved'::public.event_review_status
      and r.status = 'registered'::public.registration_status
      and e.registration_closes_at is not null
      and e.registration_closes_at > p_now
      and e.registration_closes_at <= p_now + interval '24 hours'

    union all

    select
      m.user_id,
      e.id,
      'deadline_reminder',
      'Registration closes soon',
      format('Registration for %s closes within 24 hours.', e.title),
      '/events/' || e.id::text,
      'reminder:deadline:' || e.id::text || ':' || m.user_id::text
    from public.events e
    join public.event_crews c on c.event_id = e.id
    join public.event_crew_members m on m.crew_id = c.id
    where e.status = 'published'::public.content_status
      and e.review_status = 'approved'::public.event_review_status
      and c.status = 'registered'::public.registration_status
      and m.removed_at is null
      and e.registration_closes_at is not null
      and e.registration_closes_at > p_now
      and e.registration_closes_at <= p_now + interval '24 hours'

    union all

    select
      r.user_id,
      e.id,
      'event_start_reminder',
      'Your event starts soon',
      format('%s starts within 24 hours.', e.title),
      '/events/' || e.id::text,
      'reminder:start:' || e.id::text || ':' || r.user_id::text
    from public.events e
    join public.event_registrations r on r.event_id = e.id
    where e.status = 'published'::public.content_status
      and e.review_status = 'approved'::public.event_review_status
      and r.status = 'registered'::public.registration_status
      and e.starts_at is not null
      and e.starts_at > p_now
      and e.starts_at <= p_now + interval '24 hours'

    union all

    select
      m.user_id,
      e.id,
      'event_start_reminder',
      'Your event starts soon',
      format('%s starts within 24 hours.', e.title),
      '/events/' || e.id::text,
      'reminder:start:' || e.id::text || ':' || m.user_id::text
    from public.events e
    join public.event_crews c on c.event_id = e.id
    join public.event_crew_members m on m.crew_id = c.id
    where e.status = 'published'::public.content_status
      and e.review_status = 'approved'::public.event_review_status
      and c.status = 'registered'::public.registration_status
      and m.removed_at is null
      and e.starts_at is not null
      and e.starts_at > p_now
      and e.starts_at <= p_now + interval '24 hours'
  ),
  inserted as (
    insert into public.notifications (
      user_id, event_id, kind, title, body, href, dedupe_key
    )
    select
      user_id, event_id, kind, title, body, href, dedupe_key
    from recipients
    on conflict (dedupe_key) do nothing
    returning 1
  )
  select count(*) into v_count from inserted;

  return v_count;
end;
$function$;

revoke all on function public.guard_notification_update() from public, anon, authenticated;
revoke all on function public.notify_event_registration_status() from public, anon, authenticated;
revoke all on function public.notify_event_crew_status() from public, anon, authenticated;
revoke all on function public.notify_event_crew_member() from public, anon, authenticated;
revoke all on function public.queue_event_reminders(timestamptz) from public, anon, authenticated;
grant execute on function public.queue_event_reminders(timestamptz) to service_role;

notify pgrst, 'reload schema';
