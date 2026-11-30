-- Account deletion must never delete the last owner, and the guard itself
-- must not remove any profile rows.
begin;

create extension if not exists pgtap;
select plan(6);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a6000000-0000-4000-8000-000000000001', 'owner-one@example.test', '{"provider_id":"discord-owner-one","user_name":"Owner One"}'),
  ('a6000000-0000-4000-8000-000000000002', 'owner-two@example.test', '{"provider_id":"discord-owner-two","user_name":"Owner Two"}'),
  ('a6000000-0000-4000-8000-000000000003', 'member@example.test', '{"provider_id":"discord-member","user_name":"Member"}');

insert into public.user_roles (user_id, role) values
  ('a6000000-0000-4000-8000-000000000001', 'owner');

-- A bootstrapped local database already has an owner. Remove that extra
-- owner inside this transaction so the last-owner assertions stay isolated.
delete from public.user_roles
where role = 'owner' and user_id <> 'a6000000-0000-4000-8000-000000000001';

set local role authenticated;
set local request.jwt.claims = '{"sub":"a6000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_ok(
  $$select public.assert_self_deletion_allowed()$$,
  'P0001', 'last owner cannot delete their account',
  'the only owner cannot start self-deletion'
);
reset role;

select is(
  (select count(*)::int from public.profiles where id = 'a6000000-0000-4000-8000-000000000001'),
  1,
  'the guard leaves the last owner profile intact'
);

select throws_ok(
  $$delete from public.user_roles
    where user_id = 'a6000000-0000-4000-8000-000000000001' and role = 'owner'$$,
  'P0001', 'last owner cannot be removed',
  'the cascade backstop refuses to remove the last owner role'
);

insert into public.user_roles (user_id, role) values
  ('a6000000-0000-4000-8000-000000000002', 'owner');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a6000000-0000-4000-8000-000000000001","role":"authenticated"}';
select lives_ok(
  $$select public.assert_self_deletion_allowed()$$,
  'an owner can proceed when another owner exists'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a6000000-0000-4000-8000-000000000003","role":"authenticated"}';
select lives_ok(
  $$select public.assert_self_deletion_allowed()$$,
  'a non-owner can proceed'
);
reset role;

select ok(
  to_regprocedure('public.delete_my_account()') is null,
  'the profile-deleting RPC is gone'
);

select * from finish();
rollback;