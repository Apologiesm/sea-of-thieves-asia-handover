-- Self-service registration is a durable fact, not a correction. The 0054
-- trigger records organizer and Staff UPDATE corrections; this trigger records
-- the member's own committed registration, withdrawal and reinstatement.
-- An organizer registering themselves is included: 0054 has no INSERT trigger,
-- and that is exactly the row a dispute would question.

create or replace function public.audit_event_registration_member()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_created_by uuid;
  v_is_organizer boolean;
  v_is_staff boolean;
  v_action text;
  v_before jsonb;
  v_after jsonb;
  v_previous_status public.registration_status;
begin
  -- Only the member's own write. A service-role or organizer write for
  -- somebody else has no self actor to attribute.
  if v_actor is null or new.user_id is distinct from v_actor then
    return null;
  end if;

  select e.created_by
  into v_created_by
  from public.events e
  where e.id = new.event_id;

  if not found then
    return null;
  end if;

  v_is_organizer := v_created_by = v_actor;
  v_is_staff := public.is_admin();

  -- 0054 already owns organizer and Staff UPDATE corrections. Skip only
  -- UPDATE here so a self-correction is not duplicated. INSERT must never
  -- be skipped: 0054 is AFTER UPDATE only, so an organizer's own
  -- registration would otherwise have no audit row at all.
  if tg_op = 'UPDATE' and (v_is_organizer or v_is_staff) then
    return null;
  end if;

  if tg_op = 'INSERT' then
    v_action := 'event_registration_created';
    v_before := null;
    v_after := jsonb_build_object('status', new.status);
    v_previous_status := null;
  elsif tg_op = 'UPDATE' then
    if new.status is not distinct from old.status then
      return null;
    end if;

    v_action := case new.status
      when 'cancelled'::public.registration_status then 'event_registration_withdrawn'
      else 'event_registration_reinstated'
    end;
    v_before := jsonb_build_object('status', old.status);
    v_after := jsonb_build_object('status', new.status);
    v_previous_status := old.status;
  else
    return null;
  end if;

  -- Keep the row even if the acting account no longer has a profile.
  if v_actor is not null and not exists (
    select 1 from public.profiles where id = v_actor
  ) then
    v_actor := null;
  end if;

  insert into public.audit_log (
    actor_id, action, target_type, target_id, target_ref, metadata, before, after
  )
  values (
    v_actor,
    v_action,
    'event_registration',
    null,
    new.event_id::text || ':' || new.user_id::text,
    jsonb_build_object(
      'source', 'trigger',
      'operation', tg_op,
      'event_id', new.event_id,
      'user_id', new.user_id,
      'actor_role', case
        when v_is_organizer then 'organizer'
        when v_is_staff then 'staff'
        else 'member'
      end,
      'previous_status', v_previous_status,
      'new_status', new.status
    ),
    v_before,
    v_after
  );

  return null;
end;
$$;

drop trigger if exists event_registrations_audit_member on public.event_registrations;
create trigger event_registrations_audit_member
  after insert or update on public.event_registrations
  for each row execute function public.audit_event_registration_member();

revoke all on function public.audit_event_registration_member() from public;
revoke all on function public.audit_event_registration_member() from anon, authenticated;

notify pgrst, 'reload schema';
