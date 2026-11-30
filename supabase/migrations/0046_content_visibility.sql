-- Make is_enabled an actual visibility switch.
--
-- Public select branches now require is_enabled, while authors, moderators
-- and admins keep their existing ability to read their own/queued rows for
-- editing. A trigger prevents an author from flipping a hidden row back on.

create or replace function public.guard_content_enabled()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;
  if new.is_enabled and not old.is_enabled and not public.is_admin() then
    raise exception 'hidden content can only be re-enabled by staff';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_content_enabled() from public;
grant execute on function public.guard_content_enabled() to authenticated, service_role;

do $$
declare
  t text;
begin
  foreach t in array array['events', 'guides', 'announcements', 'gallery_items', 'comments']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_guard_enabled', t);
    execute format(
      'create trigger %I before update of is_enabled on public.%I for each row execute function public.guard_content_enabled()',
      t || '_guard_enabled', t
    );
  end loop;
end $$;

drop policy if exists "guides_select" on public.guides;
create policy "guides_select" on public.guides
  for select to anon, authenticated
  using ((status = 'published' and is_enabled) or public.is_moderator());

drop policy if exists "announcements_select" on public.announcements;
create policy "announcements_select" on public.announcements
  for select to anon, authenticated
  using ((status = 'published' and is_enabled) or public.is_moderator());

drop policy if exists "gallery_items_select" on public.gallery_items;
create policy "gallery_items_select" on public.gallery_items
  for select to anon, authenticated
  using (
    (status = 'approved' and is_enabled)
    or public.is_moderator()
    or uploader_id = auth.uid()
  );

drop policy if exists "events_select_reviewed_or_authorized" on public.events;
create policy "events_select_reviewed_or_authorized" on public.events
  for select to anon, authenticated
  using (
    (status = 'published' and review_status = 'approved' and is_enabled)
    or public.is_admin()
    or created_by = auth.uid()
  );

drop policy if exists "comments_select" on public.comments;
create policy "comments_select" on public.comments
  for select to anon, authenticated
  using ((status = 'published' and is_enabled) or public.is_moderator());

drop policy if exists "official_updates_select" on public.official_updates;
create policy "official_updates_select" on public.official_updates
  for select to anon, authenticated
  using (not hidden or public.is_admin());
