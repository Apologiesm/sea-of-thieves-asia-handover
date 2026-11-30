-- Phase 3 crew audit. These triggers run after the mutation guard, so an
-- audit insert failure aborts the crew or membership change in the same
-- transaction. Only operational identifiers are stored; profile contact
-- details and tokens never enter the audit payload.
create or replace function public.event_crew_audit_role(p_event_id uuid, p_captain_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    return 'service';
  end if;
  if v_actor = p_captain_id then
    return 'captain';
  end if;
  if exists (select 1 from public.events e where e.id = p_event_id and e.created_by = v_actor) then
    return 'organizer';
  end if;
  if public.is_admin() then
    return 'staff';
  end if;
  if public.has_event_permission(p_event_id, 'manage_registrations') then
    return 'helper';
  end if;
  return 'member';
end;
$$;

create or replace function public.audit_event_crew_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_correction boolean;
  v_metadata jsonb;
begin
  if v_actor is not null and not exists (select 1 from public.profiles p where p.id = v_actor) then
    v_actor := null;
  end if;
  v_role := public.event_crew_audit_role(new.event_id, new.captain_id);
  v_correction := v_role in ('organizer', 'staff', 'helper')
    and v_actor is distinct from new.captain_id;
  v_metadata := jsonb_build_object(
    'source', 'trigger',
    'operation', tg_op,
    'event_id', new.event_id,
    'crew_id', new.id,
    'captain_id', new.captain_id,
    'actor_role', v_role,
    'correction', v_correction
  );

  if tg_op = 'INSERT' then
    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    ) values (
      v_actor,
      'event_crew_registered',
      'event_crew',
      new.id,
      new.event_id::text || ':' || new.id::text,
      v_metadata,
      null,
      jsonb_build_object('name', new.name, 'status', new.status, 'captain_id', new.captain_id)
    );
    return null;
  end if;

  if new.name is distinct from old.name then
    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    ) values (
      v_actor,
      'event_crew_updated',
      'event_crew',
      new.id,
      new.event_id::text || ':' || new.id::text,
      v_metadata,
      jsonb_build_object('name', old.name),
      jsonb_build_object('name', new.name)
    );
  end if;

  if new.status is distinct from old.status then
    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    ) values (
      v_actor,
      case when new.status = 'cancelled'::public.registration_status
        then 'event_crew_withdrawn' else 'event_crew_reinstated' end,
      'event_crew',
      new.id,
      new.event_id::text || ':' || new.id::text,
      v_metadata,
      jsonb_build_object('status', old.status),
      jsonb_build_object('status', new.status)
    );
  end if;

  return null;
end;
$$;

create or replace function public.audit_event_crew_member_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_captain_id uuid;
  v_correction boolean;
  v_self_withdrawal boolean;
  v_metadata jsonb;
  v_before jsonb;
  v_after jsonb;
begin
  if v_actor is not null and not exists (select 1 from public.profiles p where p.id = v_actor) then
    v_actor := null;
  end if;

  select c.captain_id into v_captain_id
  from public.event_crews c where c.id = new.crew_id;
  if not found then
    return null;
  end if;

  v_role := public.event_crew_audit_role(new.event_id, v_captain_id);
  v_correction := v_role in ('organizer', 'staff', 'helper')
    and v_actor is distinct from v_captain_id
    and v_actor is distinct from new.user_id;
  v_self_withdrawal := false;
  if tg_op = 'UPDATE' then
    if old.removed_at is null
       and new.removed_at is not null
       and v_actor is not null
       and v_actor = new.user_id
       and v_actor is distinct from v_captain_id then
      v_self_withdrawal := true;
    end if;
  end if;

  v_metadata := jsonb_build_object(
    'source', 'trigger',
    'operation', tg_op,
    'event_id', new.event_id,
    'crew_id', new.crew_id,
    'member_user_id', new.user_id,
    'actor_role', v_role,
    'correction', v_correction,
    'self_withdrawal', v_self_withdrawal
  );

  if tg_op = 'INSERT' then
    if new.removed_at is null then
      insert into public.audit_log (
        actor_id, action, target_type, target_id, target_ref, metadata, before, after
      ) values (
        v_actor,
        'event_crew_member_added',
        'event_crew_member',
        new.crew_id,
        new.event_id::text || ':' || new.crew_id::text || ':' || new.user_id::text,
        v_metadata,
        null,
        jsonb_build_object('member_type', new.member_type, 'removed_at', new.removed_at)
      );
    end if;
    return null;
  end if;

  if old.removed_at is not distinct from new.removed_at
     and old.member_type is not distinct from new.member_type
     and old.checked_in_at is not distinct from new.checked_in_at
     and old.checked_in_by is not distinct from new.checked_in_by then
    return null;
  end if;

  -- A removal or a withdrawn crew can clear attendance. Keep that change as
  -- its own audit row before recording the larger removal event.
  if old.checked_in_at is not null and new.checked_in_at is null then
    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    ) values (
      v_actor,
      'event_crew_member_checkin_cleared',
      'event_crew_member',
      new.crew_id,
      new.event_id::text || ':' || new.crew_id::text || ':' || new.user_id::text,
      v_metadata,
      jsonb_build_object('checked_in_at', old.checked_in_at, 'checked_in_by', old.checked_in_by),
      jsonb_build_object('checked_in_at', new.checked_in_at, 'checked_in_by', new.checked_in_by)
    );
  end if;

  if old.removed_at is null and new.removed_at is not null then
    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    ) values (
      v_actor,
      'event_crew_member_removed',
      'event_crew_member',
      new.crew_id,
      new.event_id::text || ':' || new.crew_id::text || ':' || new.user_id::text,
      v_metadata,
      jsonb_build_object('member_type', old.member_type, 'removed_at', old.removed_at),
      jsonb_build_object('member_type', new.member_type, 'removed_at', new.removed_at)
    );
    return null;
  end if;

  if old.removed_at is not null and new.removed_at is null then
    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    ) values (
      v_actor,
      'event_crew_member_added',
      'event_crew_member',
      new.crew_id,
      new.event_id::text || ':' || new.crew_id::text || ':' || new.user_id::text,
      v_metadata,
      jsonb_build_object('member_type', old.member_type, 'removed_at', old.removed_at),
      jsonb_build_object('member_type', new.member_type, 'removed_at', new.removed_at)
    );
    return null;
  end if;

  if old.member_type is distinct from new.member_type then
    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    ) values (
      v_actor,
      'event_crew_member_type_changed',
      'event_crew_member',
      new.crew_id,
      new.event_id::text || ':' || new.crew_id::text || ':' || new.user_id::text,
      v_metadata,
      jsonb_build_object('member_type', old.member_type),
      jsonb_build_object('member_type', new.member_type)
    );
  end if;

  if old.checked_in_at is null and new.checked_in_at is not null then
    v_before := jsonb_build_object('checked_in_at', old.checked_in_at, 'checked_in_by', old.checked_in_by);
    v_after := jsonb_build_object('checked_in_at', new.checked_in_at, 'checked_in_by', new.checked_in_by);
    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    ) values (
      v_actor,
      'event_crew_member_checked_in',
      'event_crew_member',
      new.crew_id,
      new.event_id::text || ':' || new.crew_id::text || ':' || new.user_id::text,
      v_metadata,
      v_before,
      v_after
    );
  end if;

  return null;
end;
$$;

drop trigger if exists event_crews_audit_change on public.event_crews;
create trigger event_crews_audit_change
  after insert or update on public.event_crews
  for each row execute function public.audit_event_crew_change();

drop trigger if exists event_crew_members_audit_change on public.event_crew_members;
create trigger event_crew_members_audit_change
  after insert or update on public.event_crew_members
  for each row execute function public.audit_event_crew_member_change();

revoke all on function public.event_crew_audit_role(uuid, uuid) from public;
revoke all on function public.event_crew_audit_role(uuid, uuid) from anon, authenticated;
revoke all on function public.audit_event_crew_change() from public;
revoke all on function public.audit_event_crew_change() from anon, authenticated;
revoke all on function public.audit_event_crew_member_change() from public;
revoke all on function public.audit_event_crew_member_change() from anon, authenticated;

notify pgrst, 'reload schema';