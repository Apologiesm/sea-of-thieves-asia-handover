-- Durable audit rows for content changes that are hard to record after the
-- fact: deletes remove the ownership row, and content writes must not succeed
-- without an audit row if the audit write fails.

create or replace function public.audit_event_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
begin
  -- Keep the audit row even when a deleted account no longer has a profile.
  if v_actor is not null and not exists (
    select 1 from public.profiles where id = v_actor
  ) then
    v_actor := null;
  end if;

  if tg_op = 'INSERT' then
    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata
    )
    values (
      v_actor,
      'event_created',
      'event',
      new.id,
      new.id::text,
      jsonb_build_object(
        'source', 'trigger',
        'operation', tg_op,
        'review_status', new.review_status
      )
    );
    return null;
  end if;

  if tg_op = 'UPDATE' then
    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata
    )
    values (
      v_actor,
      'event_updated',
      'event',
      new.id,
      new.id::text,
      jsonb_build_object(
        'source', 'trigger',
        'operation', tg_op,
        'status', new.status,
        'review_status', new.review_status
      )
    );

    -- Pin requests are their own audit action. Approval/rejection is not a
    -- cancellation, so only pending -> none is logged here.
    if old.pin_request_status is distinct from 'pending'
       and new.pin_request_status = 'pending' then
      insert into public.audit_log (
        actor_id, action, target_type, target_id, target_ref, metadata
      )
      values (
        v_actor,
        'event_pin_requested',
        'event',
        new.id,
        new.id::text,
        jsonb_build_object(
          'source', 'trigger',
          'operation', 'pin_requested',
          'requested_by', new.pin_requested_by,
          'requested_pin', new.pin_requested_pin
        )
      );
    elsif old.pin_request_status = 'pending'
          and new.pin_request_status = 'none' then
      insert into public.audit_log (
        actor_id, action, target_type, target_id, target_ref, metadata
      )
      values (
        v_actor,
        'event_pin_request_cancelled',
        'event',
        new.id,
        new.id::text,
        jsonb_build_object(
          'source', 'trigger',
          'operation', 'pin_request_cancelled',
          'requested_by', old.pin_requested_by,
          'requested_pin', old.pin_requested_pin
        )
      );
    end if;

    return null;
  end if;

  if tg_op = 'DELETE' then
    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata
    )
    values (
      v_actor,
      'event_deleted',
      'event',
      old.id,
      old.id::text,
      jsonb_build_object(
        'source', 'trigger',
        'operation', tg_op,
        'created_by', old.created_by
      )
    );
    return null;
  end if;

  return null;
end;
$$;

drop trigger if exists events_audit_change on public.events;
create trigger events_audit_change
  after insert or update or delete on public.events
  for each row execute function public.audit_event_change();

create or replace function public.audit_announcement_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is not null and not exists (
    select 1 from public.profiles where id = v_actor
  ) then
    v_actor := null;
  end if;

  insert into public.audit_log (
    actor_id, action, target_type, target_id, target_ref, metadata
  )
  values (
    v_actor,
    'announcement_deleted',
    'announcement',
    old.id,
    old.id::text,
    jsonb_build_object(
      'source', 'trigger',
      'operation', tg_op,
      'author_id', old.author_id
    )
  );
  return null;
end;
$$;

drop trigger if exists announcements_audit_delete on public.announcements;
create trigger announcements_audit_delete
  after delete on public.announcements
  for each row execute function public.audit_announcement_delete();

create or replace function public.audit_gallery_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is not null and not exists (
    select 1 from public.profiles where id = v_actor
  ) then
    v_actor := null;
  end if;

  insert into public.audit_log (
    actor_id, action, target_type, target_id, target_ref, metadata
  )
  values (
    v_actor,
    'gallery_deleted',
    'gallery_item',
    old.id,
    old.id::text,
    jsonb_build_object(
      'source', 'trigger',
      'operation', tg_op,
      'uploader_id', old.uploader_id
    )
  );
  return null;
end;
$$;

drop trigger if exists gallery_items_audit_delete on public.gallery_items;
create trigger gallery_items_audit_delete
  after delete on public.gallery_items
  for each row execute function public.audit_gallery_delete();

revoke all on function public.audit_event_change() from public;
revoke all on function public.audit_announcement_delete() from public;
revoke all on function public.audit_gallery_delete() from public;
