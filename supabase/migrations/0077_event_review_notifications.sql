-- Event review notifications: the submitter hears about the decision, and
-- Staff/Guardians get a review request. Partners (moderators) are not reviewers
-- and never receive these notifications.

begin;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'registration_confirmed',
  'registration_cancelled',
  'waitlist_joined',
  'waitlist_promoted',
  'crew_confirmed',
  'crew_waitlisted',
  'crew_promoted',
  'deadline_reminder',
  'event_start_reminder',
  'event_submitted',
  'event_review_request',
  'event_approved',
  'event_rejected'
));

create or replace function public.notify_event_review_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_event_title text := left(coalesce(new.title, 'Untitled event'), 90);
  v_stamp text := to_char(coalesce(new.updated_at, now()), 'YYYYMMDDHH24MISSUS');
  v_kind text;
  v_title text;
  v_body text;
  v_href text;
  v_key text;
begin
  if tg_op = 'INSERT' then
    if new.review_status <> 'pending'::public.event_review_status then
      return null;
    end if;
  elsif new.review_status is not distinct from old.review_status then
    return null;
  end if;

  if new.review_status = 'pending'::public.event_review_status then
    -- The creator gets a receipt once per submission. A content edit resets
    -- review to pending, so the timestamp gives each re-submission its own key.
    insert into public.notifications (
      user_id, event_id, kind, title, body, href, dedupe_key
    ) values (
      new.created_by,
      new.id,
      'event_submitted',
      'Event submitted for review',
      format('Your event, %s, is waiting for a Staff member or Guardian to review it. We will notify you when a decision is made.', v_event_title),
      '/events/manage',
      'event:submitted:' || new.id::text || ':' || v_stamp
    )
    on conflict (dedupe_key) do nothing;

    insert into public.notifications (
      user_id, event_id, kind, title, body, href, dedupe_key
    )
    select
      r.user_id,
      new.id,
      'event_review_request',
      'Event needs review',
      format('An event, %s, is waiting for a Staff member or Guardian to review it.', v_event_title),
      '/admin/events',
      'event:review:' || new.id::text || ':' || r.user_id::text || ':' || v_stamp
    from public.user_roles r
    where r.role in ('admin', 'owner')
      and r.user_id <> new.created_by
    on conflict (dedupe_key) do nothing;
    return null;
  end if;

  if new.review_status = 'approved'::public.event_review_status then
    v_kind := 'event_approved';
    v_title := 'Event approved';
    v_body := format('Your event, %s, was approved and is now visible on the public calendar.', v_event_title);
    v_href := '/events/' || new.id::text;
    v_key := 'event:approved:' || new.id::text || ':' || v_stamp;
  elsif new.review_status = 'rejected'::public.event_review_status then
    v_kind := 'event_rejected';
    v_title := 'Event not approved';
    v_body := format('Your event, %s, was not approved. You can edit the details and submit it again, or contact Staff if you need help.', v_event_title);
    v_href := '/events/' || new.id::text || '/edit';
    v_key := 'event:rejected:' || new.id::text || ':' || v_stamp;
  else
    return null;
  end if;

  insert into public.notifications (
    user_id, event_id, kind, title, body, href, dedupe_key
  ) values (
    new.created_by, new.id, v_kind, v_title, v_body, v_href, v_key
  )
  on conflict (dedupe_key) do nothing;

  return null;
end;
$function$;

drop trigger if exists events_notify_review_status on public.events;
create trigger events_notify_review_status
  after insert or update on public.events
  for each row execute function public.notify_event_review_status();

revoke all on function public.notify_event_review_status() from public;

commit;
