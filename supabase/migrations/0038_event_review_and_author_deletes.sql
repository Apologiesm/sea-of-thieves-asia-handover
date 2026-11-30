-- The generic admin policy from Master Control would otherwise grant admins
-- site-wide announcement deletion, bypassing the author-scoped delete policy.
drop policy if exists "announcements_master_admin_all" on public.announcements;
drop policy if exists "announcements_delete_admin" on public.announcements;
create policy "announcements_delete_author_admin" on public.announcements
  for delete to authenticated
  using (public.is_admin() and author_id = auth.uid());

-- Events require an explicit staff review before they can appear publicly.
do $$ begin
  create type public.event_review_status as enum ('pending', 'approved', 'rejected');
exception when duplicate_object then null;
end $$;

alter table public.events
  add column if not exists review_status public.event_review_status not null default 'approved';

-- Existing moderator-wide policy on this table is not appropriate for a queue
-- reserved to admins and owners.
drop policy if exists "events_master_admin_all" on public.events;

create index if not exists events_review_queue_idx
  on public.events (review_status, created_at desc);

-- Replace permissive legacy event policies with ownership and review-aware rules.
drop policy if exists "events_select" on public.events;
drop policy if exists "events_select_host" on public.events;
drop policy if exists "events_insert_authorized" on public.events;
drop policy if exists "events_insert_mod" on public.events;
drop policy if exists "events_update_authorized" on public.events;
drop policy if exists "events_update_mod" on public.events;

create policy "events_select_reviewed_or_authorized" on public.events
  for select to anon, authenticated
  using (
    (status = 'published' and review_status = 'approved')
    or public.is_admin()
    or created_by = auth.uid()
  );

create policy "events_admin_all" on public.events
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "events_insert_member_pending" on public.events
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and review_status = 'pending'
  );

create policy "events_update_author_or_admin" on public.events
  for update to authenticated
  using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());

create policy "events_delete_author_or_admin" on public.events
  for delete to authenticated
  using (created_by = auth.uid() or public.is_admin());

-- A submitter cannot self-approve (or replace the reviewer/status through a
-- direct Supabase request). Only admins can change the review decision.
create or replace function public.guard_event_review_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    -- Every new row, including inserts through privileged service APIs, starts
    -- in the queue and hidden from the public calendar.
    new.review_status := 'pending'::public.event_review_status;
    new.status := 'draft'::public.content_status;
    return new;
  end if;

  if row(new.title, new.slug, new.description, new.event_type, new.region, new.platform,
         new.timezone, new.starts_at, new.ends_at, new.location,
         new.discord_event_url, new.image_url, new.max_attendees)
     is distinct from
     row(old.title, old.slug, old.description, old.event_type, old.region, old.platform,
         old.timezone, old.starts_at, old.ends_at, old.location,
         old.discord_event_url, old.image_url, old.max_attendees) then
    -- Content edits require a fresh review, even when performed by staff.
    new.review_status := 'pending'::public.event_review_status;
    new.status := 'draft'::public.content_status;
    return new;
  end if;

  if auth.role() = 'service_role' then
    if new.status = 'published'::public.content_status
       and new.review_status <> 'approved'::public.event_review_status then
      raise exception 'events must be approved before publication';
    end if;
    return new;
  end if;

  if not public.is_admin() then
    if new.status is distinct from old.status
       and new.status <> 'draft'::public.content_status then
      raise exception 'only an admin can publish or change event visibility';
    end if;
    if new.review_status is distinct from old.review_status
       and new.review_status <> 'pending'::public.event_review_status then
      raise exception 'only an admin can approve or reject an event';
    end if;
    if new.review_status = 'pending'::public.event_review_status then
      new.status := 'draft'::public.content_status;
    end if;
  end if;

  if new.status = 'published'::public.content_status
     and new.review_status <> 'approved'::public.event_review_status then
    raise exception 'events must be approved before publication';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_event_review_status() from public;

drop trigger if exists events_guard_review_status on public.events;
create trigger events_guard_review_status
  before insert or update on public.events
  for each row execute function public.guard_event_review_status();
