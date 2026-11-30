-- Guardian (owner) events do not need peer review. Staff and member
-- submissions keep the existing review queue.
create or replace function public.guard_event_review_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if public.is_owner_role() then
      return new;
    end if;

    -- Every other new row starts in the queue and hidden from the public calendar.
    new.review_status := 'pending'::public.event_review_status;
    new.status := 'draft'::public.content_status;
    return new;
  end if;

  -- The creator identity blocks self-review, except for the Guardian.
  if old.created_by = auth.uid()
     and not public.is_owner_role()
     and new.review_status is distinct from old.review_status
     and new.review_status in ('approved'::public.event_review_status, 'rejected'::public.event_review_status) then
    raise exception 'event creators cannot approve or reject their own event';
  end if;

  if row(new.title, new.slug, new.description, new.event_type, new.region, new.platform,
         new.timezone, new.starts_at, new.ends_at, new.location,
         new.discord_event_url, new.image_url, new.max_attendees)
     is distinct from
     row(old.title, old.slug, old.description, old.event_type, old.region, old.platform,
         old.timezone, old.starts_at, old.ends_at, old.location,
         old.discord_event_url, old.image_url, old.max_attendees)
     and not public.is_owner_role() then
    -- Content edits by everyone except the Guardian require a fresh review.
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
