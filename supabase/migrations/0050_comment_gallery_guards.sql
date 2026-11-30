-- Step 5: close Partner moderation and gallery self-promotion gaps.

-- Partners (moderators) may moderate comments they did not author. The
-- author-scoped policy in 0012 still allows an author to edit their own body.
drop policy if exists "comments_update_moderator" on public.comments;
create policy "comments_update_moderator" on public.comments
  for update to authenticated
  using (public.is_moderator())
  with check (public.is_moderator());

-- Authors may edit their own comment body but may not change moderation
-- status. Service-role operations (auth.uid() is null) remain trusted.
create or replace function public.guard_comment_status()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is null or public.is_moderator() then
    return new;
  end if;

  if new.status is distinct from old.status then
    raise exception 'comment status can only be changed by a moderator';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_comment_status() from public;

drop trigger if exists comments_guard_status on public.comments;
create trigger comments_guard_status
  before update on public.comments
  for each row execute function public.guard_comment_status();

-- A member may submit and edit their own gallery row, but featuring and
-- ordering are staff decisions. Service-role Master writes are trusted.
create or replace function public.guard_gallery_order()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is null or public.is_moderator() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.is_featured is true or new.sort_order is distinct from 0 then
      raise exception 'only staff can feature or reorder gallery items';
    end if;
  elsif new.is_featured is distinct from old.is_featured then
    raise exception 'only staff can feature or unfeature gallery items';
  elsif new.sort_order is distinct from old.sort_order then
    raise exception 'only staff can reorder gallery items';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_gallery_order() from public;

drop trigger if exists gallery_items_guard_order on public.gallery_items;
create trigger gallery_items_guard_order
  before insert or update of is_featured, sort_order
  on public.gallery_items
  for each row execute function public.guard_gallery_order();
