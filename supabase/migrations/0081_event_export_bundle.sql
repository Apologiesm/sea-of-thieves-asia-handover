-- Organizer export bundle. Roster fields are available to every event
-- manager. Verified contact details (email, Discord username, region, platform,
-- language) are included only for the event creator or a Staff/Guardian admin,
-- so event Helpers can export the roster without receiving private contact
-- information.

begin;

create or replace function public.get_event_export_bundle(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $function$
declare
  v_event public.events%rowtype;
  v_organizer text;
  v_can_contacts boolean;
  v_rows jsonb;
  v_contacts jsonb;
begin
  if not public.has_event_permission(p_event_id, 'manage_registrations') then
    raise exception 'registration management permission required';
  end if;

  select * into v_event from public.events where id = p_event_id;
  if not found then
    raise exception 'event not found';
  end if;

  v_can_contacts := v_event.created_by = auth.uid() or public.is_admin();

  select coalesce(nullif(p.display_name, ''), 'Organizer')::text
  into v_organizer
  from public.profiles p
  where p.id = v_event.created_by;

  with participants as (
    select
      'solo'::text as entry_type,
      r.user_id,
      r.status,
      r.checked_in_at,
      r.created_at as registered_at,
      null::text as crew_name,
      null::text as crew_role
    from public.event_registrations r
    where r.event_id = p_event_id

    union all

    select
      'crew'::text as entry_type,
      m.user_id,
      c.status,
      m.checked_in_at,
      m.created_at as registered_at,
      c.name::text as crew_name,
      case
        when m.user_id = c.captain_id then 'captain'
        when m.member_type = 'substitute'::public.event_crew_member_type then 'substitute'
        else 'main'
      end::text as crew_role
    from public.event_crews c
    join public.event_crew_members m
      on m.crew_id = c.id and m.event_id = c.event_id
    where c.event_id = p_event_id
      and m.removed_at is null
  ),
  ranked as (
    select
      participants.*,
      case
        when participants.status = 'waitlisted'::public.registration_status
        then row_number() over (
          partition by participants.status
          order by participants.registered_at, participants.user_id
        )
        else null
      end as waitlist_position
    from participants
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'entry_type', ranked.entry_type,
      'display_name', coalesce(nullif(p.display_name, ''), 'Pirate'),
      'sot_gamertag', coalesce(nullif(p.sot_gamertag, ''), ''),
      'crew_name', ranked.crew_name,
      'crew_role', ranked.crew_role,
      'status', ranked.status::text,
      'registered_at', ranked.registered_at,
      'checked_in_at', ranked.checked_in_at,
      'waitlist_position', ranked.waitlist_position
    )
    order by
      case ranked.status
        when 'registered'::public.registration_status then 0
        when 'waitlisted'::public.registration_status then 1
        else 2
      end,
      ranked.entry_type,
      lower(coalesce(ranked.crew_name, '')),
      lower(coalesce(p.display_name, '')),
      ranked.registered_at,
      ranked.user_id
  ), '[]'::jsonb)
  into v_rows
  from ranked
  left join public.profiles p on p.id = ranked.user_id;

  if v_can_contacts then
    with participants as (
      select
        r.user_id,
        r.status,
        r.created_at as registered_at,
        null::text as crew_name
      from public.event_registrations r
      where r.event_id = p_event_id
        and r.status in ('registered'::public.registration_status, 'waitlisted'::public.registration_status)

      union all

      select
        m.user_id,
        c.status,
        m.created_at as registered_at,
        c.name::text as crew_name
      from public.event_crews c
      join public.event_crew_members m
        on m.crew_id = c.id and m.event_id = c.event_id
      where c.event_id = p_event_id
        and m.removed_at is null
        and c.status in ('registered'::public.registration_status, 'waitlisted'::public.registration_status)
    )
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'display_name', coalesce(nullif(p.display_name, ''), 'Pirate'),
        'sot_gamertag', coalesce(nullif(p.sot_gamertag, ''), ''),
        'discord_username', nullif(coalesce(u.raw_user_meta_data ->> 'global_name', u.raw_user_meta_data ->> 'user_name'), ''),
        'email', case when u.email_confirmed_at is not null then u.email else null end,
        'region', nullif(pp.region, ''),
        'platform', nullif(pp.platform, ''),
        'preferred_language', nullif(pp.preferred_language, ''),
        'status', participants.status::text,
        'crew_name', participants.crew_name
      )
      order by
        case participants.status
          when 'registered'::public.registration_status then 0
          else 1
        end,
        lower(coalesce(participants.crew_name, '')),
        lower(coalesce(p.display_name, '')),
        participants.registered_at,
        participants.user_id
    ), '[]'::jsonb)
    into v_contacts
    from participants
    left join public.profiles p on p.id = participants.user_id
    left join auth.users u on u.id = participants.user_id
    left join public.profile_private pp on pp.user_id = participants.user_id;
  else
    v_contacts := '[]'::jsonb;
  end if;

  return jsonb_build_object(
    'event', jsonb_build_object(
      'id', v_event.id,
      'title', v_event.title,
      'starts_at', v_event.starts_at,
      'ends_at', v_event.ends_at,
      'timezone', v_event.timezone,
      'region', v_event.region,
      'platform', v_event.platform,
      'location', v_event.location,
      'status', v_event.status::text,
      'registration_format', v_event.registration_format::text,
      'registration_closes_at', v_event.registration_closes_at,
      'max_attendees', v_event.max_attendees,
      'organizer_name', v_organizer,
      'created_at', v_event.created_at
    ),
    'contacts_allowed', v_can_contacts,
    'rows', coalesce(v_rows, '[]'::jsonb),
    'contacts', coalesce(v_contacts, '[]'::jsonb)
  );
end;
$function$;

revoke all on function public.get_event_export_bundle(uuid) from public, anon;
grant execute on function public.get_event_export_bundle(uuid) to authenticated;

notify pgrst, 'reload schema';

commit;
