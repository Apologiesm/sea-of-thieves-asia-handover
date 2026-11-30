-- 0084: gallery approval notifications reach only the uploader and stay
-- idempotent when a moderator edits an already-approved item.
begin;

create extension if not exists pgtap;

select plan(5);

insert into auth.users (id, email, raw_user_meta_data) values
  ('fa000000-0000-4000-8000-000000000001', 'gallery-uploader@example.test',
   '{"provider_id":"gallery-uploader","user_name":"Gallery Uploader"}'),
  ('fa000000-0000-4000-8000-000000000002', 'gallery-staff@example.test',
   '{"provider_id":"gallery-staff","user_name":"Gallery Staff"}');

insert into public.user_roles (user_id, role) values
  ('fa000000-0000-4000-8000-000000000002', 'admin');

set local role authenticated;
set local request.jwt.claims = '{"sub":"fa000000-0000-4000-8000-000000000001","role":"authenticated"}';
insert into public.gallery_items (
  id, uploader_id, caption, source_type, media_kind, external_url, provider
) values (
  'fc000000-0000-4000-8000-000000000001',
  'fa000000-0000-4000-8000-000000000001',
  'A quiet outpost at dawn',
  'link',
  'video',
  'https://www.youtube.com/watch?v=JcH58MCdhHQ',
  'youtube'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"fa000000-0000-4000-8000-000000000002","role":"authenticated"}';
update public.gallery_items
set status = 'approved', moderated_by = 'fa000000-0000-4000-8000-000000000002'
where id = 'fc000000-0000-4000-8000-000000000001';
reset role;

select is(
  (select count(*)::int from public.notifications
   where user_id = 'fa000000-0000-4000-8000-000000000001'
     and kind = 'gallery_approved'),
  1,
  'the uploader receives one approval notification'
);

select is(
  (select href from public.notifications
   where user_id = 'fa000000-0000-4000-8000-000000000001'
     and kind = 'gallery_approved'),
  '/gallery/fc000000-0000-4000-8000-000000000001',
  'the notification links to the approved gallery item'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"fa000000-0000-4000-8000-000000000002","role":"authenticated"}';
update public.gallery_items
set caption = 'A quiet outpost at dawn, revised'
where id = 'fc000000-0000-4000-8000-000000000001';
reset role;

select is(
  (select count(*)::int from public.notifications
   where user_id = 'fa000000-0000-4000-8000-000000000001'
     and kind = 'gallery_approved'),
  1,
  'editing an approved item does not duplicate the notification'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"fa000000-0000-4000-8000-000000000001","role":"authenticated"}';
insert into public.gallery_items (
  id, uploader_id, caption, source_type, media_kind, external_url, provider
) values (
  'fc000000-0000-4000-8000-000000000002',
  'fa000000-0000-4000-8000-000000000001',
  'A rejected test clip',
  'link',
  'video',
  'https://www.youtube.com/watch?v=JcH58MCdhHQ',
  'youtube'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"fa000000-0000-4000-8000-000000000002","role":"authenticated"}';
update public.gallery_items
set status = 'rejected'
where id = 'fc000000-0000-4000-8000-000000000002';
reset role;

select is(
  (select count(*)::int from public.notifications
   where user_id = 'fa000000-0000-4000-8000-000000000001'
     and kind = 'gallery_approved'),
  1,
  'a rejection does not send an approval notification'
);

select is(
  (select count(*)::int from public.notifications
   where user_id = 'fa000000-0000-4000-8000-000000000001'
     and kind = 'gallery_approved'
     and body like '%A quiet outpost at dawn%'),
  1,
  'the notification names the approved submission'
);

select * from finish();
rollback;
