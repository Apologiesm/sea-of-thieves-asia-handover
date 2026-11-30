-- Waitlisted crews can keep building and adjusting their roster without
-- consuming event capacity. Cancelled crews remain closed.
create or replace function public.add_event_crew_member(
  p_crew_id uuid,
  p_user_id uuid,
  p_member_type public.event_crew_member_type
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_event public.events%rowtype;
  v_crew public.event_crews%rowtype;
  v_role text;
  v_existing public.event_crew_members%rowtype;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if p_user_id is null then raise exception 'member is required'; end if;
  if p_member_type is null
     or p_member_type not in ('main'::public.event_crew_member_type, 'substitute'::public.event_crew_member_type) then
    raise exception 'invalid crew member type';
  end if;

  select event_id into v_crew.event_id from public.event_crews where id = p_crew_id;
  if not found then raise exception 'crew not found'; end if;
  select * into v_event from public.events where id = v_crew.event_id for update;
  select * into v_crew from public.event_crews where id = p_crew_id for update;
  if not found then raise exception 'crew not found'; end if;

  v_role := public.event_crew_manager_role(v_event.id);
  if v_role is null then
    if v_crew.captain_id <> v_actor then raise exception 'crew management permission required'; end if;
    if v_event.registration_closes_at is null or clock_timestamp() >= v_event.registration_closes_at then
      raise exception 'registration has closed';
    end if;
    if v_event.status <> 'published'::public.content_status
       or v_event.review_status <> 'approved'::public.event_review_status then
      raise exception 'crew registration is not open for this event';
    end if;
  end if;

  if v_event.registration_format <> 'crew'::public.event_registration_format then
    raise exception 'this event does not use crew registration';
  end if;
  if v_crew.status not in (
       'registered'::public.registration_status,
       'waitlisted'::public.registration_status
     ) then
    raise exception 'the crew is withdrawn';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_user_id and p.visibility in ('public'::public.profile_visibility, 'members'::public.profile_visibility)
  ) then
    raise exception 'member profile is not visible to signed-in members';
  end if;

  if exists (
    select 1 from public.event_registrations r
    where r.event_id = v_event.id and r.user_id = p_user_id
      and r.status = 'registered'::public.registration_status
  ) then
    raise exception 'this user is already registered individually for the event';
  end if;

  if exists (
    select 1 from public.event_crew_members m
    where m.event_id = v_event.id and m.user_id = p_user_id
      and m.removed_at is null and m.crew_id <> p_crew_id
  ) then
    raise exception 'this user is already a member of another crew';
  end if;

  select * into v_existing from public.event_crew_members
  where crew_id = p_crew_id and user_id = p_user_id
  for update;

  if found then
    if v_existing.removed_at is null then
      raise exception 'this user is already a member of the crew';
    end if;
    update public.event_crew_members
    set removed_at = null, member_type = p_member_type,
        checked_in_at = null, checked_in_by = null
    where crew_id = p_crew_id and user_id = p_user_id;
  else
    insert into public.event_crew_members (crew_id, event_id, user_id, member_type)
    values (p_crew_id, v_event.id, p_user_id, p_member_type);
  end if;
end;
$$;

create or replace function public.set_event_crew_member_type(
  p_crew_id uuid,
  p_user_id uuid,
  p_member_type public.event_crew_member_type
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_event public.events%rowtype;
  v_crew public.event_crews%rowtype;
  v_role text;
  v_current public.event_crew_member_type;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if p_member_type is null
     or p_member_type not in ('main'::public.event_crew_member_type, 'substitute'::public.event_crew_member_type) then
    raise exception 'invalid crew member type';
  end if;

  select event_id into v_crew.event_id from public.event_crews where id = p_crew_id;
  if not found then raise exception 'crew not found'; end if;
  select * into v_event from public.events where id = v_crew.event_id for update;
  select * into v_crew from public.event_crews where id = p_crew_id for update;
  if not found then raise exception 'crew not found'; end if;

  v_role := public.event_crew_manager_role(v_event.id);
  if v_role is null then
    if v_crew.captain_id <> v_actor then raise exception 'crew management permission required'; end if;
    if v_event.registration_closes_at is null or clock_timestamp() >= v_event.registration_closes_at then
      raise exception 'registration has closed';
    end if;
  end if;

  if p_user_id = v_crew.captain_id and p_member_type <> 'main'::public.event_crew_member_type then
    raise exception 'the crew captain cannot be removed or demoted';
  end if;
  if v_crew.status not in (
       'registered'::public.registration_status,
       'waitlisted'::public.registration_status
     ) then
    raise exception 'the crew is withdrawn';
  end if;

  select member_type into v_current
  from public.event_crew_members
  where crew_id = p_crew_id and user_id = p_user_id and removed_at is null
  for update;
  if not found then raise exception 'crew member not found'; end if;
  if v_current = p_member_type then return; end if;

  update public.event_crew_members set member_type = p_member_type
  where crew_id = p_crew_id and user_id = p_user_id and removed_at is null;
end;
$$;
