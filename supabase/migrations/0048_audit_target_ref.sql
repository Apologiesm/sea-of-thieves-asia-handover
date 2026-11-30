-- Audit references that are not UUIDs: keep target_id for real UUIDs and
-- store the original reference (root, external IDs) in target_ref.

alter table public.audit_log
  add column if not exists target_ref text;

update public.audit_log
set target_ref = target_id::text
where target_ref is null and target_id is not null;

drop function if exists public.log_admin_action(text, text, uuid, jsonb);

create or replace function public.log_admin_action(
  p_action text,
  p_target_type text,
  p_target_ref text,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_target_ref text := btrim(coalesce(p_target_ref, ''));
  v_target_id uuid;
  v_is_admin boolean;
begin
  if v_actor is null then
    raise exception 'authentication required';
  end if;

  if v_target_ref = '' then
    raise exception 'audit target reference required';
  end if;

  if v_target_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_target_id := v_target_ref::uuid;
  end if;

  v_is_admin := public.is_admin();

  if not v_is_admin then
    if not public.is_moderator() then
      raise exception 'audit authorization required';
    end if;

    -- Partner allowlist. Literal action + target_type only; no prefixes or
    -- wildcards. Every new Partner action must be added deliberately.
    if v_target_id is null then
      raise exception 'partner audit targets must be UUIDs';
    end if;

    if p_action = 'announcement_created' and p_target_type = 'announcement' then
      if not exists (
        select 1 from public.announcements
        where id = v_target_id and author_id = v_actor
      ) then
        raise exception 'audit target not owned';
      end if;
    elsif p_action = 'announcement_updated' and p_target_type = 'announcement' then
      if not exists (
        select 1 from public.announcements where id = v_target_id
      ) then
        raise exception 'audit target not found';
      end if;
    elsif p_action = 'announcement_deleted' and p_target_type = 'announcement' then
      if not exists (
        select 1 from public.announcements
        where id = v_target_id and author_id = v_actor
      ) then
        raise exception 'audit target not owned';
      end if;
    elsif p_action in ('gallery_approved', 'gallery_rejected') and p_target_type = 'gallery_item' then
      if not exists (
        select 1 from public.gallery_items where id = v_target_id
      ) then
        raise exception 'audit target not found';
      end if;
    elsif p_action in ('comment_published', 'comment_hidden', 'comment_removed') and p_target_type = 'comment' then
      if not exists (
        select 1 from public.comments where id = v_target_id
      ) then
        raise exception 'audit target not found';
      end if;
    elsif p_action in ('event_created', 'event_updated', 'event_deleted') and p_target_type = 'event' then
      if not exists (
        select 1 from public.events
        where id = v_target_id and created_by = v_actor
      ) then
        raise exception 'audit target not owned';
      end if;
    else
      raise exception 'audit action not permitted for partner';
    end if;
  end if;

  -- The temporary Guardian entrance logs the session it just created; an admin
  -- must not be able to write a login record for a different account.
  if p_action = 'owner.login' and v_target_ref <> v_actor::text then
    raise exception 'login audit target must be the actor';
  end if;

  insert into public.audit_log (
    actor_id, action, target_type, target_id, target_ref, metadata
  )
  values (
    v_actor,
    p_action,
    p_target_type,
    v_target_id,
    v_target_ref,
    coalesce(p_metadata, '{}'::jsonb)
  );
end;
$$;

revoke all on function public.log_admin_action(text, text, text, jsonb) from public;
grant execute on function public.log_admin_action(text, text, text, jsonb) to authenticated, service_role;

notify pgrst, 'reload schema';
