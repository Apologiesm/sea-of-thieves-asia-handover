-- Self-service account deletion is a guard-only step. The API verifies the
-- service-role client, calls this function, then deletes the auth user. The
-- auth.users -> profiles cascade removes all app rows atomically, so a failed
-- auth deletion can no longer leave a profile-less login behind.

create or replace function public.assert_self_deletion_allowed()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;

  -- Serialize deletion attempts so two owners cannot both observe two owners
  -- and then delete themselves at the same time.
  perform pg_advisory_xact_lock(hashtext('public.self_deletion_guard')::bigint);

  if exists (
    select 1 from public.user_roles
    where user_id = v_uid and role = 'owner'::public.user_role
  ) and (
    select count(*) from public.user_roles
    where role = 'owner'::public.user_role
  ) <= 1 then
    raise exception 'last owner cannot delete their account';
  end if;
end;
$$;

comment on function public.assert_self_deletion_allowed() is
  'Refuses self-deletion by the last owner; does not delete any rows.';

-- The guard RPC runs in its own transaction, so two owners could pass the
-- check at the same time and both proceed. This trigger is the final backstop:
-- it runs inside the auth-user deletion transaction, where the cascade removes
-- user_roles, and refuses to remove the last owner row.
create or replace function public.prevent_last_owner_role_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.role = 'owner'::public.user_role
     and (select count(*) from public.user_roles where role = 'owner'::public.user_role) <= 1 then
    raise exception 'last owner cannot be removed';
  end if;
  return old;
end;
$$;

drop trigger if exists user_roles_prevent_last_owner_delete on public.user_roles;
create trigger user_roles_prevent_last_owner_delete
  before delete on public.user_roles
  for each row execute function public.prevent_last_owner_role_delete();

revoke all on function public.assert_self_deletion_allowed() from public;
grant execute on function public.assert_self_deletion_allowed() to authenticated;

-- The old function deleted the profile before auth deletion, which could
-- strand a login without a profile. It is no longer safe or used.
drop function if exists public.delete_my_account();

notify pgrst, 'reload schema';