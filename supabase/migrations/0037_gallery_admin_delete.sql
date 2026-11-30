-- Gallery deletion for owners and admins.
--
-- Uploaders can already delete their own rows through gallery_items_delete_own.
-- Owners are treated as admins by public.is_admin(), so this policy is the
-- missing half of the story: staff can remove anyone's gallery content.

drop policy if exists "gallery_items_delete_admin" on public.gallery_items;
create policy "gallery_items_delete_admin" on public.gallery_items
  for delete to authenticated using (public.is_admin());
