-- Structured before/after values for the audit viewer. One row per action
-- stays intact; only the changed event fields are stored in each object.

alter table public.audit_log
  add column if not exists before jsonb default null,
  add column if not exists after jsonb default null;

-- Replace the 0049 event audit function without editing the applied migration.
-- The tracked list mirrors the review guard plus visibility, feature and pin
-- state. Timestamps, ownership and unrelated counters are deliberately omitted.
create or replace function public.audit_event_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_fields text[] := array[
    'title', 'slug', 'description', 'event_type', 'region', 'platform',
    'timezone', 'starts_at', 'ends_at', 'location', 'discord_event_url',
    'image_url', 'max_attendees', 'status', 'review_status', 'is_enabled',
    'is_featured', 'pin_request_status', 'pin_requested_pin',
    'pin_requested_by', 'pin_requested_at', 'pin_reviewed_by',
    'pin_reviewed_at'
  ];
  v_before jsonb;
  v_after jsonb;
begin
  -- Keep the audit row even when a deleted account no longer has a profile.
  if v_actor is not null and not exists (
    select 1 from public.profiles where id = v_actor
  ) then
    v_actor := null;
  end if;

  if tg_op = 'INSERT' then
    select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
      into v_after
      from jsonb_each(to_jsonb(new))
      where key = any(v_fields);

    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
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
      ),
      null,
      v_after
    );
    return null;
  end if;

  if tg_op = 'UPDATE' then
    -- Parallel objects, one key per changed field. A no-op tracked update
    -- stores nulls rather than an empty diff.
    select
      coalesce(
        jsonb_object_agg(key, old_value)
          filter (where old_value is distinct from new_value),
        '{}'::jsonb
      ),
      coalesce(
        jsonb_object_agg(key, new_value)
          filter (where old_value is distinct from new_value),
        '{}'::jsonb
      )
      into v_before, v_after
      from (
        select o.key, o.value as old_value, n.value as new_value
        from jsonb_each(to_jsonb(old)) as o
        join jsonb_each(to_jsonb(new)) as n on n.key = o.key
        where o.key = any(v_fields)
      ) as diff;

    if v_before = '{}'::jsonb then
      v_before := null;
      v_after := null;
    end if;

    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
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
      ),
      v_before,
      v_after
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
    select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
      into v_before
      from jsonb_each(to_jsonb(old))
      where key = any(v_fields);

    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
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
      ),
      v_before,
      null
    );
    return null;
  end if;

  return null;
end;
$$;

notify pgrst, 'reload schema';
