-- Announcement deletion: the author may delete their own post, at Partner level.
--
-- Before this, deletion required Staff-or-above AND authorship (policy
-- announcements_delete_author_admin from 0038). A Partner who wrote an
-- announcement could only archive it. The route in
-- src/app/api/announcements/[id]/route.ts now allows Partner-and-above, so this
-- policy has to match or the database will reject the delete the route permits.
--
-- Deletion of someone else's post is still refused: authorship is checked here
-- as well as in the route.

drop policy if exists "announcements_delete_author_admin" on public.announcements;
drop policy if exists "announcements_delete_author" on public.announcements;

create policy "announcements_delete_author" on public.announcements
  for delete to authenticated
  using (public.is_moderator() and author_id = auth.uid());
