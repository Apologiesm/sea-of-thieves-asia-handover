-- 0076: event regions accept only the seven public options.
begin;

create extension if not exists pgtap;

select plan(3);

insert into auth.users (id, email, raw_user_meta_data)
values (
  'e9000000-0000-4000-8000-000000000001',
  'region-test@example.test',
  '{"provider_id":"region-test","user_name":"Region Tester"}'
);

select lives_ok(
  $$insert into public.events (title, slug, created_by, region)
    values ('Asia event', 'region-asia', 'e9000000-0000-4000-8000-000000000001', 'Asia')$$,
  'Asia is an accepted event region'
);

select throws_ok(
  $$insert into public.events (title, slug, created_by, region)
    values ('Legacy event', 'region-legacy', 'e9000000-0000-4000-8000-000000000001', 'Southeast Asia')$$,
  '23514',
  null,
  'legacy sub-region values are rejected by the constraint'
);

select throws_ok(
  $$insert into public.events (title, slug, created_by, region)
    values ('Unknown event', 'region-unknown', 'e9000000-0000-4000-8000-000000000001', 'Atlantis')$$,
  '23514',
  null,
  'unknown region values are rejected by the constraint'
);

select * from finish();
rollback;
