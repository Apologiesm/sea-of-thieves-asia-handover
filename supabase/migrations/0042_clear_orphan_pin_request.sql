-- A profile deletion nulls pin_requested_by through its foreign key. Treat
-- that as withdrawing the pending request instead of blocking the account
-- deletion or leaving an orphaned request in the owner queue.
create or replace function public.guard_event_pin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_owner boolean := false;
begin
  if tg_op = 'UPDATE'
     and new.pin_requested_by is null
     and new.pin_request_status = 'pending' then
    new.pin_request_status := 'none';
    new.pin_requested_pin := null;
    new.pin_requested_at := null;
    new.pin_reviewed_by := null;
    new.pin_reviewed_at := null;
  end if;

  if auth.uid() is not null then
    v_is_owner := public.is_owner_role();

    if tg_op = 'INSERT' then
      if not v_is_owner then
        if new.is_featured is true then
          raise exception 'only the site owner can pin or unpin events';
        end if;
        if new.pin_request_status is distinct from 'none' then
          raise exception 'pin requests are made from an existing event';
        end if;
        if new.pin_requested_by is not null
           or new.pin_requested_at is not null
           or new.pin_reviewed_by is not null
           or new.pin_reviewed_at is not null then
          raise exception 'pin request details cannot be set on a new event';
        end if;
      end if;
    else
      if new.is_featured is distinct from old.is_featured and not v_is_owner then
        raise exception 'only the site owner can pin or unpin events';
      end if;

      if not v_is_owner then
        if new.pin_request_status is distinct from old.pin_request_status
           and new.pin_request_status not in ('none', 'pending') then
          raise exception 'only the site owner can approve or reject a pin request';
        end if;

        -- Clearing the reviewer is allowed (cancelling a request); setting one
        -- is not.
        if (new.pin_reviewed_by is distinct from old.pin_reviewed_by
            and new.pin_reviewed_by is not null)
           or (new.pin_reviewed_at is distinct from old.pin_reviewed_at
            and new.pin_reviewed_at is not null) then
          raise exception 'only the site owner can review a pin request';
        end if;

        if new.pin_requested_by is distinct from old.pin_requested_by
           and new.pin_requested_by is not null
           and new.pin_requested_by is distinct from auth.uid() then
          raise exception 'a pin request must be made for yourself';
        end if;

        if new.pin_request_status = 'pending' then
          if new.pin_requested_by is distinct from auth.uid() then
            raise exception 'a pin request must be made for yourself';
          end if;
          if new.pin_requested_pin is null or new.pin_requested_at is null then
            raise exception 'a pin request needs a direction and a timestamp';
          end if;
        end if;
      end if;
    end if;
  end if;

  -- The public homepage may only carry a published, approved event. If an
  -- already-pinned event is unpublished or sent back for review, drop the pin
  -- rather than leaving a hidden event in the feature slot.
  if new.is_featured is true
     and (new.status <> 'published'::public.content_status
       or new.review_status <> 'approved'::public.event_review_status) then
    if tg_op = 'UPDATE' and new.is_featured is not distinct from old.is_featured then
      new.is_featured := false;
    else
      raise exception 'events must be published and approved before pinning';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_event_pin() from public;
