-- Phase 2: event-scoped helper assignments, one-time invitation links, and
-- append-only helper audit. Helpers are an assignment, never a global role.

create type public.event_helper_status as enum ('active', 'revoked');
create type public.event_helper_permission as enum (
  'manage_registrations',
  'manage_rounds_matches_scores',
  'manage_announcements',
  'export_event_data',
  'manage_helpers'
);

create table public.event_helpers (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status public.event_helper_status not null default 'active',
  permissions public.event_helper_permission[] not null,
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz not null default now(),
  revoked_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id),
  constraint event_helpers_permissions_present
    check (cardinality(permissions) between 1 and 5),
  constraint event_helpers_status_timestamps check (
    (status = 'active' and revoked_at is null)
    or (status = 'revoked' and revoked_at is not null)
  )
);

create index event_helpers_user_status_idx
  on public.event_helpers (user_id, status);
create index event_helpers_event_status_idx
  on public.event_helpers (event_id, status);

create table public.event_helper_invites (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  token_hash text not null unique,
  permissions public.event_helper_permission[] not null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint event_helper_invites_token_hash_format
    check (token_hash ~ '^[0-9a-f]{64}$'),
  constraint event_helper_invites_permissions_present
    check (cardinality(permissions) between 1 and 5),
  constraint event_helper_invites_expiry_order
    check (expires_at > created_at),
  constraint event_helper_invites_terminal_state
    check (not (accepted_at is not null and revoked_at is not null))
);

create index event_helper_invites_event_created_idx
  on public.event_helper_invites (event_id, created_at desc);
create index event_helper_invites_pending_idx
  on public.event_helper_invites (event_id, expires_at)
  where accepted_at is null and revoked_at is null;

alter table public.event_helpers enable row level security;
alter table public.event_helper_invites enable row level security;

-- Invitations are deliberately not readable by clients: the hash is a
-- bearer capability. The security-definer RPCs below expose only safe fields.
revoke all on public.event_helper_invites from public;
revoke all on public.event_helper_invites from anon, authenticated;
grant all on public.event_helper_invites to service_role;

revoke all on public.event_helpers from public;
revoke all on public.event_helpers from anon, authenticated;
grant select, update on public.event_helpers to authenticated;
grant all on public.event_helpers to service_role;

create or replace function public.event_actor_permissions(p_event_id uuid)
returns public.event_helper_permission[]
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_event_id is null then '{}'::public.event_helper_permission[]
    when public.is_admin() or exists (
      select 1 from public.events e
      where e.id = p_event_id and e.created_by = auth.uid()
    ) then enum_range(null::public.event_helper_permission)::public.event_helper_permission[]
    else coalesce((
      select h.permissions
      from public.event_helpers h
      where h.event_id = p_event_id
        and h.user_id = auth.uid()
        and h.status = 'active'
    ), '{}'::public.event_helper_permission[])
  end;
$$;

create or replace function public.has_event_permission(
  p_event_id uuid,
  p_permission public.event_helper_permission
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_permission is not null
     and p_permission = any(public.event_actor_permissions(p_event_id));
$$;

create or replace function public.is_event_helper(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.event_helpers h
    where h.event_id = p_event_id
      and h.user_id = auth.uid()
      and h.status = 'active'
  );
$$;

create or replace function public.can_grant_event_helper_permissions(
  p_event_id uuid,
  p_permissions public.event_helper_permission[]
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor_permissions public.event_helper_permission[];
  v_is_creator boolean;
  v_is_staff boolean;
begin
  if p_permissions is null
     or cardinality(p_permissions) < 1
     or cardinality(p_permissions) > 5 then
    return false;
  end if;

  if exists (select 1 from unnest(p_permissions) p where p is null) then
    return false;
  end if;

  select e.created_by = auth.uid()
    into v_is_creator
  from public.events e
  where e.id = p_event_id;

  if not found then
    return false;
  end if;

  v_is_staff := public.is_admin();
  v_actor_permissions := public.event_actor_permissions(p_event_id);

  if v_is_creator or v_is_staff then
    return true;
  end if;

  if not ('manage_helpers' = any(v_actor_permissions)) then
    return false;
  end if;

  -- A delegated manager cannot create another manager or grant anything
  -- outside the permissions they personally hold.
  if 'manage_helpers' = any(p_permissions) then
    return false;
  end if;

  return p_permissions <@ v_actor_permissions;
end;
$$;

create or replace function public.get_event_access(p_event_id uuid)
returns table (
  is_creator boolean,
  is_staff boolean,
  permissions public.event_helper_permission[]
)
language sql
stable
security definer
set search_path = public
as $$
  select
    e.created_by = auth.uid(),
    public.is_admin(),
    public.event_actor_permissions(e.id)
  from public.events e
  where e.id = p_event_id;
$$;

create or replace function public.guard_event_helper_assignment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_created_by uuid;
  v_accepting boolean := coalesce(current_setting('app.helper_invite_accept', true), 'off') = 'on';
  v_is_creator boolean;
  v_is_staff boolean;
  v_actor_permissions public.event_helper_permission[];
begin
  if new.permissions is null
     or cardinality(new.permissions) < 1
     or cardinality(new.permissions) > 5 then
    raise exception 'a helper needs at least one permission';
  end if;

  if exists (select 1 from unnest(new.permissions) p where p is null) then
    raise exception 'helper permissions cannot contain nulls';
  end if;

  select array_agg(distinct permission order by permission)
    into new.permissions
  from unnest(new.permissions) permission;

  select e.created_by
    into v_created_by
  from public.events e
  where e.id = new.event_id;

  if not found then
    raise exception 'event not found';
  end if;

  if v_created_by = new.user_id then
    raise exception 'the event creator already manages this event';
  end if;

  v_is_creator := v_actor is not null and v_created_by = v_actor;
  v_is_staff := public.is_admin();

  if tg_op = 'INSERT' then
    if not (v_accepting or v_is_creator or v_is_staff) then
      raise exception 'only an event manager can add a helper';
    end if;

    if v_accepting and new.user_id <> v_actor then
      raise exception 'an invitation can only be accepted by its recipient';
    end if;

    if not v_accepting and not public.can_grant_event_helper_permissions(new.event_id, new.permissions) then
      raise exception 'helper permissions exceed the inviter permissions';
    end if;

    new.status := 'active';
    new.created_at := now();
    new.accepted_at := now();
    new.revoked_at := null;
    new.updated_at := now();
    return new;
  end if;

  if new.event_id is distinct from old.event_id
     or new.user_id is distinct from old.user_id
     or new.created_at is distinct from old.created_at then
    raise exception 'helper assignment identity cannot be changed';
  end if;

  new.invited_by := old.invited_by;
  new.created_at := old.created_at;
  new.accepted_at := old.accepted_at;
  new.updated_at := now();

  if v_accepting then
    if v_actor is null or new.user_id <> v_actor then
      raise exception 'an invitation can only be accepted by its recipient';
    end if;
    if old.status = 'active' then
      raise exception 'already a helper for this event';
    end if;
    if new.status <> 'active' then
      raise exception 'invitation acceptance must activate the helper';
    end if;
    new.revoked_at := null;
    new.accepted_at := now();
    return new;
  end if;

  v_actor_permissions := public.event_actor_permissions(new.event_id);

  if not (v_is_creator or v_is_staff) then
    if not public.has_event_permission(new.event_id, 'manage_helpers') then
      raise exception 'helper management permission required';
    end if;
    if old.user_id = v_actor then
      raise exception 'a helper manager cannot change their own assignment';
    end if;
    if old.permissions @> array['manage_helpers']::public.event_helper_permission[] then
      raise exception 'a helper manager cannot change another manager';
    end if;
    if new.permissions @> array['manage_helpers']::public.event_helper_permission[] then
      raise exception 'only the creator or Staff can grant manage_helpers';
    end if;
    if not (new.permissions <@ v_actor_permissions) then
      raise exception 'helper permissions exceed the manager permissions';
    end if;
  end if;

  if new.status is distinct from old.status then
    if old.status = 'active' and new.status = 'revoked' then
      new.revoked_at := now();
    elsif old.status = 'revoked' and new.status = 'active' then
      new.revoked_at := null;
      new.accepted_at := now();
    else
      raise exception 'invalid helper status transition';
    end if;
  else
    new.revoked_at := old.revoked_at;
  end if;

  if old.status = 'revoked' and new.permissions is distinct from old.permissions then
    raise exception 'a revoked helper cannot have permissions changed';
  end if;

  if new.status = 'active' then
    new.revoked_at := null;
  elsif new.revoked_at is null then
    new.revoked_at := now();
  end if;

  return new;
end;
$$;

create or replace function public.guard_event_helper_invite()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.permissions is null
     or cardinality(new.permissions) < 1
     or cardinality(new.permissions) > 5 then
    raise exception 'an invitation needs at least one permission';
  end if;

  if exists (select 1 from unnest(new.permissions) p where p is null) then
    raise exception 'invitation permissions cannot contain nulls';
  end if;

  select array_agg(distinct permission order by permission)
    into new.permissions
  from unnest(new.permissions) permission;

  if not public.has_event_permission(new.event_id, 'manage_helpers') then
    raise exception 'helper management permission required';
  end if;

  if not public.can_grant_event_helper_permissions(new.event_id, new.permissions) then
    raise exception 'invitation permissions exceed the inviter permissions';
  end if;

  new.created_by := auth.uid();
  new.created_at := now();
  return new;
end;
$$;

create or replace function public.guard_event_helper_invite_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.event_id is distinct from old.event_id
     or new.created_by is distinct from old.created_by
     or new.token_hash is distinct from old.token_hash
     or new.permissions is distinct from old.permissions
     or new.expires_at is distinct from old.expires_at
     or new.created_at is distinct from old.created_at then
    raise exception 'invitation identity and permissions cannot be changed';
  end if;

  if old.accepted_at is not null or old.revoked_at is not null then
    raise exception 'invitation is already terminal';
  end if;

  if new.accepted_at is not null and new.revoked_at is not null then
    raise exception 'invitation cannot be accepted and revoked';
  end if;

  return new;
end;
$$;

create or replace function public.create_event_helper_invite(
  p_event_id uuid,
  p_token_hash text,
  p_permissions public.event_helper_permission[],
  p_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;

  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid invitation token';
  end if;

  if p_expires_at is null or p_expires_at <= now() then
    raise exception 'invitation expiry must be in the future';
  end if;

  if not public.can_grant_event_helper_permissions(p_event_id, p_permissions) then
    raise exception 'invitation permissions exceed the inviter permissions';
  end if;

  insert into public.event_helper_invites (
    event_id, created_by, token_hash, permissions, expires_at
  )
  values (
    p_event_id, auth.uid(), p_token_hash, p_permissions, p_expires_at
  )
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.revoke_event_helper_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event_id uuid;
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;

  select event_id
    into v_event_id
  from public.event_helper_invites
  where id = p_invite_id
  for update;

  if not found then
    raise exception 'invitation not found';
  end if;

  if not public.has_event_permission(v_event_id, 'manage_helpers') then
    raise exception 'helper management permission required';
  end if;

  update public.event_helper_invites
  set revoked_at = now()
  where id = p_invite_id
    and accepted_at is null
    and revoked_at is null;

  if not found then
    raise exception 'invitation is no longer active';
  end if;
end;
$$;

create or replace function public.get_event_helper_invite_preview(p_token_hash text)
returns table (
  event_id uuid,
  event_title text,
  starts_at timestamptz,
  permissions public.event_helper_permission[],
  expires_at timestamptz,
  state text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or p_token_hash is null then
    return;
  end if;

  return query
  select
    i.event_id,
    e.title,
    e.starts_at,
    i.permissions,
    i.expires_at,
    case
      when i.revoked_at is not null then 'revoked'
      when i.accepted_at is not null then 'accepted'
      when i.expires_at <= now() then 'expired'
      else 'active'
    end::text
  from public.event_helper_invites i
  join public.events e on e.id = i.event_id
  where i.token_hash = p_token_hash;
end;
$$;

create or replace function public.accept_event_helper_invite(p_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_invite public.event_helper_invites%rowtype;
  v_existing public.event_helpers%rowtype;
  v_existing_found boolean;
  v_event_created_by uuid;
begin
  if v_actor is null then
    raise exception 'authentication required';
  end if;

  select *
    into v_invite
  from public.event_helper_invites
  where token_hash = p_token_hash
  for update;

  if not found then
    raise exception 'invitation not found';
  end if;

  if v_invite.revoked_at is not null then
    raise exception 'invitation has been revoked';
  end if;

  if v_invite.accepted_at is not null then
    raise exception 'invitation has already been used';
  end if;

  if v_invite.expires_at <= now() then
    raise exception 'invitation has expired';
  end if;

  select created_by
    into v_event_created_by
  from public.events
  where id = v_invite.event_id;

  if v_event_created_by = v_actor then
    raise exception 'the event creator already manages this event';
  end if;

  select *
    into v_existing
  from public.event_helpers
  where event_id = v_invite.event_id
    and user_id = v_actor
  for update;

  v_existing_found := found;

  if v_existing_found and v_existing.status = 'active' then
    raise exception 'already a helper for this event';
  end if;

  perform set_config('app.helper_invite_accept', 'on', true);

  if v_existing_found then
    update public.event_helpers
    set status = 'active',
        permissions = v_invite.permissions,
        invited_by = v_invite.created_by
    where event_id = v_invite.event_id
      and user_id = v_actor;
  else
    insert into public.event_helpers (
      event_id, user_id, status, permissions, invited_by
    )
    values (
      v_invite.event_id, v_actor, 'active', v_invite.permissions, v_invite.created_by
    );
  end if;

  update public.event_helper_invites
  set accepted_at = now(), accepted_by = v_actor
  where id = v_invite.id;

  perform set_config('app.helper_invite_accept', 'off', true);
  return v_invite.event_id;
end;
$$;

create or replace function public.list_event_helper_invites(p_event_id uuid)
returns table (
  id uuid,
  created_by uuid,
  permissions public.event_helper_permission[],
  expires_at timestamptz,
  accepted_at timestamptz,
  accepted_by uuid,
  revoked_at timestamptz,
  created_at timestamptz,
  state text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.has_event_permission(p_event_id, 'manage_helpers') then
    raise exception 'helper management permission required';
  end if;

  return query
  select
    i.id,
    i.created_by,
    i.permissions,
    i.expires_at,
    i.accepted_at,
    i.accepted_by,
    i.revoked_at,
    i.created_at,
    case
      when i.revoked_at is not null then 'revoked'
      when i.accepted_at is not null then 'accepted'
      when i.expires_at <= now() then 'expired'
      else 'active'
    end::text
  from public.event_helper_invites i
  where i.event_id = p_event_id
  order by i.created_at desc;
end;
$$;

create or replace function public.get_event_helpers(p_event_id uuid)
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  permissions public.event_helper_permission[],
  status public.event_helper_status,
  accepted_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.has_event_permission(p_event_id, 'manage_helpers') then
    raise exception 'helper management permission required';
  end if;

  return query
  select
    h.user_id,
    coalesce(nullif(p.display_name, ''), 'Pirate')::text,
    p.avatar_url,
    h.permissions,
    h.status,
    h.accepted_at
  from public.event_helpers h
  left join public.profiles p on p.id = h.user_id
  where h.event_id = p_event_id
  order by (h.status = 'revoked'), h.accepted_at;
end;
$$;

create or replace function public.audit_event_helper_invite_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
begin
  if v_actor is not null and not exists (
    select 1 from public.profiles where id = v_actor
  ) then
    v_actor := null;
  end if;

  v_role := case
    when v_actor is null then 'service'
    when exists (select 1 from public.events e where e.id = new.event_id and e.created_by = v_actor) then 'organizer'
    when public.is_admin() then 'staff'
    when public.has_event_permission(new.event_id, 'manage_helpers') then 'helper_manager'
    else 'member'
  end;

  if tg_op = 'INSERT' then
    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    )
    values (
      v_actor,
      'event_helper_invitation_created',
      'event_helper_invite',
      new.id,
      new.event_id::text || ':' || new.id::text,
      jsonb_build_object(
        'source', 'trigger',
        'operation', tg_op,
        'event_id', new.event_id,
        'permissions', to_jsonb(new.permissions),
        'expires_at', new.expires_at,
        'actor_role', v_role
      ),
      null,
      jsonb_build_object(
        'permissions', to_jsonb(new.permissions),
        'expires_at', new.expires_at
      )
    );
    return null;
  end if;

  if tg_op = 'UPDATE'
     and old.revoked_at is null
     and new.revoked_at is not null then
    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    )
    values (
      v_actor,
      'event_helper_invitation_revoked',
      'event_helper_invite',
      new.id,
      new.event_id::text || ':' || new.id::text,
      jsonb_build_object(
        'source', 'trigger',
        'operation', tg_op,
        'event_id', new.event_id,
        'permissions', to_jsonb(new.permissions),
        'actor_role', v_role
      ),
      jsonb_build_object('revoked_at', old.revoked_at),
      jsonb_build_object('revoked_at', new.revoked_at)
    );
  end if;

  return null;
end;
$$;

create or replace function public.audit_event_helper_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_created_by uuid;
  v_event_id uuid;
  v_user_id uuid;
  v_added public.event_helper_permission[];
  v_removed public.event_helper_permission[];
  v_action text;
begin
  if v_actor is not null and not exists (
    select 1 from public.profiles where id = v_actor
  ) then
    v_actor := null;
  end if;

  if tg_op = 'DELETE' then
    v_event_id := old.event_id;
    v_user_id := old.user_id;
  else
    v_event_id := new.event_id;
    v_user_id := new.user_id;
  end if;

  select e.created_by
    into v_created_by
  from public.events e
  where e.id = v_event_id;

  v_role := case
    when v_actor is null then 'service'
    when v_created_by = v_actor then 'organizer'
    when public.is_admin() then 'staff'
    when tg_op = 'INSERT' and v_user_id = v_actor then 'helper'
    when public.has_event_permission(v_event_id, 'manage_helpers') then 'helper_manager'
    else 'member'
  end;


  if tg_op = 'INSERT' then
    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    )
    values (
      v_actor,
      'event_helper_accepted',
      'event_helper',
      null,
      v_event_id::text || ':' || v_user_id::text,
      jsonb_build_object(
        'source', 'trigger',
        'operation', tg_op,
        'event_id', v_event_id,
        'user_id', v_user_id,
        'actor_role', v_role,
        'previous_status', null,
        'new_status', new.status,
        'granted', to_jsonb(new.permissions)
      ),
      null,
      jsonb_build_object(
        'status', new.status,
        'permissions', to_jsonb(new.permissions),
        'invited_by', new.invited_by,
        'accepted_at', new.accepted_at
      )
    );
    return null;
  end if;

  if tg_op = 'DELETE' then
    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    )
    values (
      v_actor,
      'event_helper_deleted',
      'event_helper',
      null,
      v_event_id::text || ':' || v_user_id::text,
      jsonb_build_object(
        'source', 'trigger',
        'operation', tg_op,
        'event_id', v_event_id,
        'user_id', v_user_id,
        'actor_role', v_role
      ),
      jsonb_build_object(
        'status', old.status,
        'permissions', to_jsonb(old.permissions),
        'invited_by', old.invited_by
      ),
      null
    );
    return null;
  end if;

  if old.status is distinct from new.status then
    v_action := case
      when new.status = 'revoked' then 'event_helper_removed'
      else 'event_helper_rejoined'
    end;

    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    )
    values (
      v_actor,
      v_action,
      'event_helper',
      null,
      v_event_id::text || ':' || v_user_id::text,
      jsonb_build_object(
        'source', 'trigger',
        'operation', tg_op,
        'event_id', v_event_id,
        'user_id', v_user_id,
        'actor_role', v_role,
        'previous_status', old.status,
        'new_status', new.status
      ),
      jsonb_build_object('status', old.status, 'revoked_at', old.revoked_at),
      jsonb_build_object('status', new.status, 'revoked_at', new.revoked_at)
    );
  end if;

  if old.permissions is distinct from new.permissions then
    select coalesce(array_agg(p order by p), '{}'::public.event_helper_permission[])
      into v_added
    from unnest(new.permissions) p
    where p <> all(old.permissions);

    select coalesce(array_agg(p order by p), '{}'::public.event_helper_permission[])
      into v_removed
    from unnest(old.permissions) p
    where p <> all(new.permissions);

    v_action := case
      when cardinality(v_added) > 0 and cardinality(v_removed) > 0 then 'event_helper_permissions_changed'
      when cardinality(v_added) > 0 then 'event_helper_permission_granted'
      else 'event_helper_permission_revoked'
    end;

    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    )
    values (
      v_actor,
      v_action,
      'event_helper',
      null,
      v_event_id::text || ':' || v_user_id::text,
      jsonb_build_object(
        'source', 'trigger',
        'operation', tg_op,
        'event_id', v_event_id,
        'user_id', v_user_id,
        'actor_role', v_role,
        'added', to_jsonb(v_added),
        'removed', to_jsonb(v_removed)
      ),
      jsonb_build_object('permissions', to_jsonb(old.permissions)),
      jsonb_build_object('permissions', to_jsonb(new.permissions))
    );
  end if;

  return null;
end;
$$;

create trigger event_helpers_set_updated_at
  before update on public.event_helpers
  for each row execute function public.set_updated_at();

drop trigger if exists event_helpers_guard_assignment on public.event_helpers;
create trigger event_helpers_guard_assignment
  before insert or update on public.event_helpers
  for each row execute function public.guard_event_helper_assignment();

drop trigger if exists event_helpers_audit_change on public.event_helpers;
create trigger event_helpers_audit_change
  after insert or update or delete on public.event_helpers
  for each row execute function public.audit_event_helper_change();

drop trigger if exists event_helper_invites_guard_insert on public.event_helper_invites;
create trigger event_helper_invites_guard_insert
  before insert on public.event_helper_invites
  for each row execute function public.guard_event_helper_invite();

drop trigger if exists event_helper_invites_guard_update on public.event_helper_invites;
create trigger event_helper_invites_guard_update
  before update on public.event_helper_invites
  for each row execute function public.guard_event_helper_invite_update();

drop trigger if exists event_helper_invites_audit_change on public.event_helper_invites;
create trigger event_helper_invites_audit_change
  after insert or update on public.event_helper_invites
  for each row execute function public.audit_event_helper_invite_change();

-- Active helpers can read their assigned event, including drafts. The normal
-- public/author policy remains untouched.
drop policy if exists "events_select_active_helper" on public.events;
create policy "events_select_active_helper" on public.events
  for select to authenticated
  using (public.is_event_helper(id));

create policy "event_helpers_select_authorized" on public.event_helpers
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.has_event_permission(event_id, 'manage_helpers')
  );

create policy "event_helpers_update_authorized" on public.event_helpers
  for update to authenticated
  using (public.has_event_permission(event_id, 'manage_helpers'))
  with check (public.has_event_permission(event_id, 'manage_helpers'));

revoke all on function public.event_actor_permissions(uuid) from public;
revoke all on function public.has_event_permission(uuid, public.event_helper_permission) from public;
revoke all on function public.is_event_helper(uuid) from public;
revoke all on function public.can_grant_event_helper_permissions(uuid, public.event_helper_permission[]) from public;
revoke all on function public.get_event_access(uuid) from public;
revoke all on function public.guard_event_helper_assignment() from public;
revoke all on function public.guard_event_helper_invite() from public;
revoke all on function public.guard_event_helper_invite_update() from public;
revoke all on function public.create_event_helper_invite(uuid, text, public.event_helper_permission[], timestamptz) from public;
revoke all on function public.revoke_event_helper_invite(uuid) from public;
revoke all on function public.get_event_helper_invite_preview(text) from public;
revoke all on function public.accept_event_helper_invite(text) from public;
revoke all on function public.list_event_helper_invites(uuid) from public;
revoke all on function public.get_event_helpers(uuid) from public;
revoke all on function public.audit_event_helper_invite_change() from public;
revoke all on function public.audit_event_helper_change() from public;

grant execute on function public.event_actor_permissions(uuid) to authenticated;
grant execute on function public.has_event_permission(uuid, public.event_helper_permission) to authenticated;
grant execute on function public.is_event_helper(uuid) to anon, authenticated;
grant execute on function public.can_grant_event_helper_permissions(uuid, public.event_helper_permission[]) to authenticated;
grant execute on function public.get_event_access(uuid) to authenticated;
grant execute on function public.create_event_helper_invite(uuid, text, public.event_helper_permission[], timestamptz) to authenticated;
grant execute on function public.revoke_event_helper_invite(uuid) to authenticated;
grant execute on function public.get_event_helper_invite_preview(text) to authenticated;
grant execute on function public.accept_event_helper_invite(text) to authenticated;
grant execute on function public.list_event_helper_invites(uuid) to authenticated;
grant execute on function public.get_event_helpers(uuid) to authenticated;

notify pgrst, 'reload schema';
