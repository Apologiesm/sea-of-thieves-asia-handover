-- Gallery approval notifications. Members who submit a link or upload hear
-- once when their work becomes live; the notification never includes private
-- profile data, and only the uploader can read it.
begin;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'registration_confirmed',
  'registration_cancelled',
  'waitlist_joined',
  'waitlist_promoted',
  'crew_confirmed',
  'crew_waitlisted',
  'crew_promoted',
  'deadline_reminder',
  'event_start_reminder',
  'event_submitted',
  'event_review_request',
  'event_approved',
  'event_rejected',
  'gallery_approved'
));

create or replace function public.notify_gallery_approval()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_caption text := left(coalesce(nullif(btrim(new.caption), ''), 'Untitled submission'), 90);
  v_body text;
begin
  if new.status = 'approved'::public.gallery_status
     and old.status is distinct from 'approved'::public.gallery_status then
    v_body := format(
      'Your gallery submission "%s" is now live in the community gallery.',
      v_caption
    );

    insert into public.notifications (
      user_id, event_id, kind, title, body, href, dedupe_key
    ) values (
      new.uploader_id,
      null,
      'gallery_approved',
      'Gallery submission approved',
      left(v_body, 500),
      '/gallery/' || new.id::text,
      'gallery:approved:' || new.id::text
    )
    on conflict (dedupe_key) do nothing;
  end if;
  return new;
end;
$function$;

revoke all on function public.notify_gallery_approval() from public;

drop trigger if exists gallery_items_notify_approval on public.gallery_items;
create trigger gallery_items_notify_approval
  after update of status on public.gallery_items
  for each row execute function public.notify_gallery_approval();

commit;
