-- Phase 4A follow-up: Discord membership state is self-readable and
-- service-role-only for writes.
begin;

create extension if not exists pgtap;
select plan(7);

insert into auth.users (id, email, raw_user_meta_data) values
  ('e7000000-0000-4000-8000-000000000001', 'member-a@example.test', '{"provider_id":"discord-member-a","user_name":"Member A"}'),
  ('e7000000-0000-4000-8000-000000000002', 'member-b@example.test', '{"provider_id":"discord-member-b","user_name":"Member B"}');

insert into public.discord_memberships (user_id, guild_id, is_member)
values
  ('e7000000-0000-4000-8000-000000000001', '1529101658645200926', true),
  ('e7000000-0000-4000-8000-000000000002', '1529101658645200926', false);

set local role authenticated;
set local request.jwt.claims = '{"sub":"e7000000-0000-4000-8000-000000000001","role":"authenticated"}';

select is(
  (select is_member from public.discord_memberships where user_id = 'e7000000-0000-4000-8000-000000000001'),
  true,
  'a member can read their own verified membership'
);

select is(
  (select guild_id from public.discord_memberships where user_id = 'e7000000-0000-4000-8000-000000000001'),
  '1529101658645200926',
  'a member can read the guild that produced their membership result'
);

select is(
  (select count(*) from public.discord_memberships),
  1::bigint,
  'a member cannot see another pirate membership row'
);

select throws_ok(
  $$update public.discord_memberships set is_member = true where user_id = 'e7000000-0000-4000-8000-000000000001'$$,
  '42501',
  'permission denied for table discord_memberships',
  'a member cannot approve their own membership'
);

select throws_ok(
  $$insert into public.discord_memberships (user_id, guild_id, is_member) values ('e7000000-0000-4000-8000-000000000002', '1529101658645200926', true)$$,
  '42501',
  'permission denied for table discord_memberships',
  'a member cannot create a membership row'
);

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select throws_ok(
  $$select * from public.discord_memberships$$,
  '42501',
  'permission denied for table discord_memberships',
  'anonymous visitors cannot read membership rows'
);

reset role;
select is(
  (select count(*) from public.discord_memberships),
  2::bigint,
  'service role still sees both rows'
);

select * from finish();
rollback;
