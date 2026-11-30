-- 0083: close two edge cases found during the deployment review.
--
-- 1. The last-owner guard must serialize the count and the delete. The RPC
--    guard runs in its own transaction, so it cannot protect the later auth
--    deletion; this trigger is the transaction that actually removes owner
--    rows. The advisory lock makes two concurrent owner deletions observe the
--    same serialized state instead of both seeing two owners.
-- 2. Events survive account deletion with created_by = NULL (the FK is
--    ON DELETE SET NULL). Review notifications must not insert a NULL
--    recipient when Staff approves or rejects such an event.

begin;

create or replace function public.prevent_last_owner_role_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.role = 'owner'::public.user_role then
    -- Same key as assert_self_deletion_allowed(); the RPC and the cascade
    -- trigger serialize against each other when both run.
    perform pg_advisory_xact_lock(hashtext('public.self_deletion_guard')::bigint);

    if (select count(*) from public.user_roles where role = 'owner'::public.user_role) <= 1 then
      raise exception 'last owner cannot be removed';
    end if;
  end if;
  return old;
end;
$$;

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
    -- A manager may still need to review an event whose creator deleted
    -- their account. Only the creator receipt depends on created_by.
    if new.created_by is not null then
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
    end if;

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
      and r.user_id is distinct from new.created_by
    on conflict (dedupe_key) do nothing;
    return null;
  end if;

  -- An event with no creator has no one to receive a decision receipt.
  if new.created_by is null then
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

revoke all on function public.notify_event_review_status() from public;

commit;