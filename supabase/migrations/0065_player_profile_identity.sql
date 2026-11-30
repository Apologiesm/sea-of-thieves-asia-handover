-- Phase 4A: player identity and private profile fields.
--
-- A Sea of Thieves gamertag is the event identity. It is optional while a
-- member browses, but required before a solo registration or crew roster entry.
-- The public roster contract lives in 0066 and never reads the private table.

-- 1. Identity columns -------------------------------------------------------
alter table public.profiles add column if not exists sot_gamertag text;
alter table public.profiles add column if not exists avatar_roster_visible boolean not null default false;

update public.profiles
set display_name = 'Pirate ' || right(id::text, 4)
where display_name is null or char_length(btrim(display_name)) < 2;

update public.profiles
set display_name = left(btrim(display_name), 64)
where char_length(btrim(display_name)) > 64;

alter table public.profiles alter column display_name set not null;

alter table public.profiles drop constraint if exists profiles_display_name_length;
alter table public.profiles add constraint profiles_display_name_length
  check (char_length(btrim(display_name)) between 2 and 64);

-- Keep the legacy profile fields for older content, but they are no longer
-- read by the identity or public roster surfaces.

-- 2. Gamertag normalization and validation ---------------------------------
create or replace function public.normalize_sot_gamertag(p_value text)
returns text
language plpgsql
immutable
set search_path = public
as $function$
declare
  v_value text;
begin
  if p_value is null then
    return null;
  end if;

  v_value := btrim(regexp_replace(normalize(p_value, NFKC), '\s+', ' ', 'g'));
  if v_value = '' then
    return null;
  end if;

  if char_length(v_value) < 3 or char_length(v_value) > 24 then
    raise exception 'Use between 3 and 24 characters for your Sea of Thieves gamertag.';
  end if;
  if v_value !~ $re$^[[:alnum:]_ .'’-]+$$re$ then
    raise exception 'Use only letters, numbers, spaces, underscores, periods, apostrophes, or hyphens in your Sea of Thieves gamertag.';
  end if;

  if lower(v_value) = any (array[
    'pirate', 'captain', 'player', 'test', 'testing', 'unknown', 'none',
    'n/a', 'na', 'gamertag', 'username', 'yourname', 'example', 'sample',
    'placeholder', 'default', 'admin', 'moderator', 'staff', 'sea of thieves',
    'sot', '123456', 'abcdef', 'qwerty'
  ]::text[]) then
    raise exception 'Choose your actual Sea of Thieves gamertag, not a placeholder.';
  end if;
  if lower(v_value) ~ '^[0-9]+$' then
    raise exception 'A Sea of Thieves gamertag cannot contain only numbers.';
  end if;
  if lower(v_value) ~ '^([[:alnum:]])\1{4,}$' then
    raise exception 'That Sea of Thieves gamertag is too repetitive. Use your actual gamertag.';
  end if;

  return v_value;
end;
$function$;

alter table public.profiles drop constraint if exists profiles_sot_gamertag_shape;
alter table public.profiles add constraint profiles_sot_gamertag_shape
  check (
    sot_gamertag is null
    or (
      char_length(sot_gamertag) between 3 and 24
      and sot_gamertag ~ $re$^[[:alnum:]_ .'’-]+$$re$
    )
  );

create unique index if not exists profiles_sot_gamertag_lower_key
  on public.profiles (lower(sot_gamertag))
  where sot_gamertag is not null;

create or replace function public.normalize_profile_identity()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  new.display_name := btrim(regexp_replace(coalesce(new.display_name, ''), '\s+', ' ', 'g'));
  if char_length(new.display_name) < 2 or char_length(new.display_name) > 64 then
    raise exception 'Display name must be between 2 and 64 characters.';
  end if;

  new.sot_gamertag := public.normalize_sot_gamertag(new.sot_gamertag);
  new.avatar_roster_visible := coalesce(new.avatar_roster_visible, false);
  return new;
end;
$function$;

drop trigger if exists profiles_normalize_identity on public.profiles;
create trigger profiles_normalize_identity
  before insert or update on public.profiles
  for each row execute function public.normalize_profile_identity();

create or replace function public.guard_profile_identity()
returns trigger
language plpgsql
as $function$
begin
  if new.discord_id is distinct from old.discord_id
     and current_user not in ('postgres', 'service_role') then
    raise exception 'discord identity cannot be changed';
  end if;
  return new;
end;
$function$;

drop trigger if exists profiles_guard_identity on public.profiles;
create trigger profiles_guard_identity
  before update on public.profiles
  for each row execute function public.guard_profile_identity();

-- 3. Private player details -------------------------------------------------
create table if not exists public.profile_private (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  region text,
  preferred_language text,
  platform text,
  twitch_url text,
  youtube_url text,
  stream_links_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profile_private_region_length check (region is null or char_length(region) <= 80),
  constraint profile_private_language_length check (preferred_language is null or char_length(preferred_language) <= 35),
  constraint profile_private_platform_check check (
    platform is null or platform in ('xbox', 'playstation', 'pc_steam', 'crossplay', 'other')
  ),
  constraint profile_private_twitch_url_check check (
    twitch_url is null
    or (char_length(twitch_url) <= 300 and twitch_url ~ $re$^https://(www\.)?twitch\.tv/[A-Za-z0-9_]{1,25}/?$$re$)
  ),
  constraint profile_private_youtube_url_check check (
    youtube_url is null
    or (char_length(youtube_url) <= 300 and youtube_url ~ $re$^https://(www\.)?(youtube\.com|youtu\.be)/[^\s<>"]+$$re$)
  )
);

alter table public.profile_private enable row level security;

drop policy if exists profile_private_select_own on public.profile_private;
create policy profile_private_select_own on public.profile_private
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists profile_private_insert_own on public.profile_private;
create policy profile_private_insert_own on public.profile_private
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists profile_private_update_own on public.profile_private;
create policy profile_private_update_own on public.profile_private
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on table public.profile_private from public;
revoke all on table public.profile_private from anon;
grant select, insert, update on table public.profile_private to authenticated;
grant all on table public.profile_private to service_role;

-- Copy the old optional fields once. Invalid legacy social URLs are dropped
-- rather than allowed to break the new constraints.
insert into public.profile_private (user_id, region, preferred_language, platform, twitch_url, youtube_url)
select
  p.id,
  nullif(btrim(p.region), ''),
  left(nullif(btrim(coalesce(p.languages[1], '')), ''), 35),
  case when lower(p.platform) in ('xbox', 'playstation', 'pc_steam', 'crossplay', 'other')
    then lower(p.platform) else null end,
  case when char_length(p.social_links ->> 'twitch') <= 300
         and p.social_links ->> 'twitch' ~ $re$^https://(www\.)?twitch\.tv/[A-Za-z0-9_]{1,25}/?$$re$
    then p.social_links ->> 'twitch' else null end,
  case when char_length(p.social_links ->> 'youtube') <= 300
         and p.social_links ->> 'youtube' ~ $re$^https://(www\.)?(youtube\.com|youtu\.be)/[^\s<>"]+$$re$
    then p.social_links ->> 'youtube' else null end
from public.profiles p
on conflict (user_id) do nothing;

drop trigger if exists profile_private_set_updated_at on public.profile_private;
create trigger profile_private_set_updated_at
  before update on public.profile_private
  for each row execute function public.set_updated_at();

-- 4. Profile authorization --------------------------------------------------
drop policy if exists profiles_master_admin_all on public.profiles;
drop policy if exists profiles_select_own_or_admin on public.profiles;
drop policy if exists profiles_update_admin on public.profiles;
drop policy if exists profiles_update_own on public.profiles;
drop policy if exists owner_select_own_profile on public.profiles;
drop policy if exists owner_update_own_profile on public.profiles;

create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = auth.uid());

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

revoke all on table public.profiles from anon;
revoke all on table public.profiles from public;
grant select, update on table public.profiles to authenticated;
grant all on table public.profiles to service_role;

drop view if exists public.public_profiles;

-- 5. Signup defaults --------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_display_name text;
  v_discord_display_name text;
begin
  v_discord_display_name := nullif(btrim(new.raw_user_meta_data ->> 'user_name'), '');
  v_display_name := coalesce(v_discord_display_name, 'Pirate ' || right(new.id::text, 4));
  v_display_name := left(v_display_name, 64);
  if char_length(v_display_name) < 2 then
    v_display_name := 'Pirate ' || right(new.id::text, 4);
  end if;

  insert into public.profiles (id, discord_id, display_name, avatar_url)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'provider_id', ''), new.id::text),
    v_display_name,
    nullif(new.raw_user_meta_data ->> 'avatar_url', '')
  );

  insert into public.user_roles (user_id, role)
  values (new.id, 'member'::public.user_role);

  return new;
end;
$function$;

-- 6. Profile audit ----------------------------------------------------------
create or replace function public.audit_profile_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_actor uuid := auth.uid();
  v_before jsonb;
  v_after jsonb;
begin
  if tg_op <> 'UPDATE' then
    return null;
  end if;

  if v_actor is not null and not exists (
    select 1 from public.profiles where id = v_actor
  ) then
    v_actor := null;
  end if;

  select
    coalesce(jsonb_object_agg(o.key, o.value) filter (where o.value is distinct from n.value), '{}'::jsonb),
    coalesce(jsonb_object_agg(o.key, n.value) filter (where o.value is distinct from n.value), '{}'::jsonb)
  into v_before, v_after
  from jsonb_each(to_jsonb(old)) as o
  join jsonb_each(to_jsonb(new)) as n on n.key = o.key
  where o.key = any (array[
    'display_name', 'avatar_url', 'avatar_roster_visible', 'sot_gamertag'
  ]::text[]);

  if v_before <> '{}'::jsonb then
    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    ) values (
      v_actor, 'profile_updated', 'profile', new.id, new.id::text,
      jsonb_build_object('source', 'trigger', 'operation', tg_op),
      v_before, v_after
    );
  end if;

  if old.sot_gamertag is distinct from new.sot_gamertag then
    insert into public.audit_log (
      actor_id, action, target_type, target_id, target_ref, metadata, before, after
    ) values (
      v_actor, 'profile_gamertag_changed', 'profile', new.id, new.id::text,
      jsonb_build_object('source', 'trigger', 'operation', tg_op),
      jsonb_build_object('sot_gamertag', old.sot_gamertag),
      jsonb_build_object('sot_gamertag', new.sot_gamertag)
    );
  end if;

  return null;
end;
$function$;

drop trigger if exists profiles_audit_change on public.profiles;
create trigger profiles_audit_change
  after update on public.profiles
  for each row execute function public.audit_profile_change();

create or replace function public.audit_profile_private_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_actor uuid := auth.uid();
  v_before jsonb;
  v_after jsonb;
begin
  if v_actor is not null and not exists (
    select 1 from public.profiles where id = v_actor
  ) then
    v_actor := null;
  end if;

  if tg_op = 'INSERT' and v_actor is null then
    return null;
  end if;

  if tg_op = 'INSERT' then
    select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
    into v_after
    from jsonb_each(to_jsonb(new))
    where key = any (array[
      'region', 'preferred_language', 'platform', 'twitch_url',
      'youtube_url', 'stream_links_public'
    ]::text[]);
  else
    select
      coalesce(jsonb_object_agg(o.key, o.value) filter (where o.value is distinct from n.value), '{}'::jsonb),
      coalesce(jsonb_object_agg(o.key, n.value) filter (where o.value is distinct from n.value), '{}'::jsonb)
    into v_before, v_after
    from jsonb_each(to_jsonb(old)) as o
    join jsonb_each(to_jsonb(new)) as n on n.key = o.key
    where o.key = any (array[
      'region', 'preferred_language', 'platform', 'twitch_url',
      'youtube_url', 'stream_links_public'
    ]::text[]);
  end if;

  if coalesce(v_before, '{}'::jsonb) = '{}'::jsonb and v_after = '{}'::jsonb then
    return null;
  end if;

  -- Private values are never written to the audit trail. Only the fact that a
  -- private field changed (and the non-sensitive sharing flag) is retained.
  if v_before ? 'region' then
    v_before := v_before || jsonb_build_object('region', case when old.region is null then null else '[redacted]' end);
  end if;
  if v_after ? 'region' then
    v_after := v_after || jsonb_build_object('region', case when new.region is null then null else '[redacted]' end);
  end if;
  if v_before ? 'preferred_language' then
    v_before := v_before || jsonb_build_object('preferred_language', case when old.preferred_language is null then null else '[redacted]' end);
  end if;
  if v_after ? 'preferred_language' then
    v_after := v_after || jsonb_build_object('preferred_language', case when new.preferred_language is null then null else '[redacted]' end);
  end if;
  if v_before ? 'platform' then
    v_before := v_before || jsonb_build_object('platform', case when old.platform is null then null else '[redacted]' end);
  end if;
  if v_after ? 'platform' then
    v_after := v_after || jsonb_build_object('platform', case when new.platform is null then null else '[redacted]' end);
  end if;
  if v_before ? 'twitch_url' then
    v_before := v_before || jsonb_build_object('twitch_url', case when old.twitch_url is null then null else '[redacted]' end);
  end if;
  if v_after ? 'twitch_url' then
    v_after := v_after || jsonb_build_object('twitch_url', case when new.twitch_url is null then null else '[redacted]' end);
  end if;
  if v_before ? 'youtube_url' then
    v_before := v_before || jsonb_build_object('youtube_url', case when old.youtube_url is null then null else '[redacted]' end);
  end if;
  if v_after ? 'youtube_url' then
    v_after := v_after || jsonb_build_object('youtube_url', case when new.youtube_url is null then null else '[redacted]' end);
  end if;

  insert into public.audit_log (
    actor_id, action, target_type, target_id, target_ref, metadata, before, after
  ) values (
    v_actor, 'profile_private_updated', 'profile', new.user_id, new.user_id::text,
    jsonb_build_object('source', 'trigger', 'operation', tg_op),
    case when tg_op = 'INSERT' then null else v_before end,
    v_after
  );

  return null;
end;
$function$;

drop trigger if exists profile_private_audit_change on public.profile_private;
create trigger profile_private_audit_change
  after insert or update on public.profile_private
  for each row execute function public.audit_profile_private_change();

revoke all on function public.audit_profile_change() from public;
revoke all on function public.audit_profile_private_change() from public;

-- 7. The only client write path for a profile -------------------------------
create or replace function public.save_player_profile(
  p_display_name text,
  p_sot_gamertag text,
  p_avatar_roster_visible boolean,
  p_region text,
  p_preferred_language text,
  p_platform text,
  p_twitch_url text,
  p_youtube_url text
)
returns void
language plpgsql
security invoker
set search_path = public
as $function$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'authentication required';
  end if;

  p_display_name := btrim(regexp_replace(coalesce(p_display_name, ''), '\s+', ' ', 'g'));
  if char_length(p_display_name) < 2 or char_length(p_display_name) > 64 then
    raise exception 'Display name must be between 2 and 64 characters.';
  end if;
  p_sot_gamertag := public.normalize_sot_gamertag(p_sot_gamertag);
  p_region := nullif(btrim(coalesce(p_region, '')), '');
  p_preferred_language := nullif(btrim(coalesce(p_preferred_language, '')), '');
  p_platform := nullif(btrim(coalesce(p_platform, '')), '');
  p_twitch_url := nullif(btrim(coalesce(p_twitch_url, '')), '');
  p_youtube_url := nullif(btrim(coalesce(p_youtube_url, '')), '');

  update public.profiles
  set display_name = p_display_name,
      sot_gamertag = p_sot_gamertag,
      avatar_roster_visible = coalesce(p_avatar_roster_visible, false),
      updated_at = now()
  where id = v_actor;

  if not found then
    raise exception 'profile not found';
  end if;

  insert into public.profile_private (
    user_id, region, preferred_language, platform, twitch_url, youtube_url
  ) values (
    v_actor, p_region, p_preferred_language, p_platform, p_twitch_url, p_youtube_url
  )
  on conflict (user_id) do update
  set region = excluded.region,
      preferred_language = excluded.preferred_language,
      platform = excluded.platform,
      twitch_url = excluded.twitch_url,
      youtube_url = excluded.youtube_url,
      updated_at = now();
end;
$function$;

revoke all on function public.save_player_profile(text, text, boolean, text, text, text, text, text) from public;
revoke all on function public.save_player_profile(text, text, boolean, text, text, text, text, text) from anon;
grant execute on function public.save_player_profile(text, text, boolean, text, text, text, text, text) to authenticated;

-- 8. Gamertag gate for event registration ----------------------------------
create or replace function public.guard_event_registration_gamertag()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  if new.status = 'registered'::public.registration_status
     and (tg_op = 'INSERT' or old.status is distinct from 'registered'::public.registration_status) then
    if not exists (
      select 1 from public.profiles p
      where p.id = new.user_id and p.sot_gamertag is not null
    ) then
      raise exception 'Sea of Thieves gamertag is required to register for this event';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists event_registrations_guard_gamertag on public.event_registrations;
create trigger event_registrations_guard_gamertag
  before insert or update of status on public.event_registrations
  for each row execute function public.guard_event_registration_gamertag();

create or replace function public.guard_event_crew_gamertag()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_user_id uuid;
begin
  if tg_table_name = 'event_crews' then
    if new.status <> 'registered'::public.registration_status then
      return new;
    end if;
    v_user_id := new.captain_id;
  else
    if new.removed_at is not null then
      return new;
    end if;
    if tg_op = 'UPDATE' and old.removed_at is null then
      return new;
    end if;
    v_user_id := new.user_id;
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = v_user_id and p.sot_gamertag is not null
  ) then
    raise exception 'a Sea of Thieves gamertag is required to register a crew';
  end if;
  return new;
end;
$function$;

drop trigger if exists event_crews_guard_gamertag on public.event_crews;
create trigger event_crews_guard_gamertag
  before insert or update of status on public.event_crews
  for each row execute function public.guard_event_crew_gamertag();

drop trigger if exists event_crew_members_guard_gamertag on public.event_crew_members;
create trigger event_crew_members_guard_gamertag
  before insert or update of removed_at on public.event_crew_members
  for each row execute function public.guard_event_crew_gamertag();

-- 9. Event-scoped candidate search -----------------------------------------
create or replace function public.search_event_crew_candidates(p_event_id uuid, p_query text)
returns table(user_id uuid, display_name text, avatar_url text)
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_actor uuid := auth.uid();
  v_query text := btrim(coalesce(p_query, ''));
  v_role text;
  v_event public.events%rowtype;
  v_is_captain boolean;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if char_length(v_query) < 2 then raise exception 'search requires at least two characters'; end if;
  if char_length(v_query) > 64 then v_query := left(v_query, 64); end if;

  select * into v_event from public.events where id = p_event_id;
  if not found then raise exception 'event not found'; end if;
  if v_event.registration_format <> 'crew'::public.event_registration_format then
    raise exception 'this event does not use crew registration';
  end if;

  v_role := public.event_crew_manager_role(p_event_id);
  v_is_captain := exists (
    select 1 from public.event_crews c where c.event_id = p_event_id and c.captain_id = v_actor
  );

  if v_role is null then
    if not v_is_captain then raise exception 'crew management permission required'; end if;
    if v_event.registration_closes_at is null or clock_timestamp() >= v_event.registration_closes_at then
      raise exception 'registration has closed';
    end if;
  end if;

  return query
  select
    p.id,
    coalesce(nullif(p.display_name, ''), 'Pirate')::text,
    case when p.avatar_roster_visible then p.avatar_url else null end
  from public.profiles p
  where p.id <> v_actor
    and p.sot_gamertag is not null
    and (
      position(lower(v_query) in lower(coalesce(p.display_name, ''))) > 0
      or position(lower(v_query) in lower(p.sot_gamertag)) > 0
    )
    and not exists (
      select 1 from public.event_registrations r
      where r.event_id = p_event_id and r.user_id = p.id
        and r.status = 'registered'::public.registration_status
    )
    and not exists (
      select 1 from public.event_crew_members m
      where m.event_id = p_event_id and m.user_id = p.id and m.removed_at is null
    )
  order by lower(coalesce(p.display_name, '')), p.id
  limit 8;
end;
$function$;

-- 10. Adding a crew member requires a gamertag ------------------------------
create or replace function public.add_event_crew_member(p_crew_id uuid, p_user_id uuid, p_member_type public.event_crew_member_type)
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_actor uuid := auth.uid();
  v_event public.events%rowtype;
  v_crew public.event_crews%rowtype;
  v_role text;
  v_existing public.event_crew_members%rowtype;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if p_user_id is null then raise exception 'member is required'; end if;
  if p_member_type is null
     or p_member_type not in ('main'::public.event_crew_member_type, 'substitute'::public.event_crew_member_type) then
    raise exception 'invalid crew member type';
  end if;

  select event_id into v_crew.event_id from public.event_crews where id = p_crew_id;
  if not found then raise exception 'crew not found'; end if;
  select * into v_event from public.events where id = v_crew.event_id for update;
  select * into v_crew from public.event_crews where id = p_crew_id for update;
  if not found then raise exception 'crew not found'; end if;

  v_role := public.event_crew_manager_role(v_event.id);
  if v_role is null then
    if v_crew.captain_id <> v_actor then raise exception 'crew management permission required'; end if;
    if v_event.registration_closes_at is null or clock_timestamp() >= v_event.registration_closes_at then
      raise exception 'registration has closed';
    end if;
    if v_event.status <> 'published'::public.content_status
       or v_event.review_status <> 'approved'::public.event_review_status then
      raise exception 'crew registration is not open for this event';
    end if;
  end if;

  if v_event.registration_format <> 'crew'::public.event_registration_format then
    raise exception 'this event does not use crew registration';
  end if;
  if v_crew.status <> 'registered'::public.registration_status then
    raise exception 'the crew is withdrawn';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_user_id and p.sot_gamertag is not null
  ) then
    raise exception 'Sea of Thieves gamertag is required to join a crew';
  end if;

  if exists (
    select 1 from public.event_registrations r
    where r.event_id = v_event.id and r.user_id = p_user_id
      and r.status = 'registered'::public.registration_status
  ) then
    raise exception 'this user is already registered individually for the event';
  end if;

  if exists (
    select 1 from public.event_crew_members m
    where m.event_id = v_event.id and m.user_id = p_user_id
      and m.removed_at is null and m.crew_id <> p_crew_id
  ) then
    raise exception 'this user is already a member of another crew';
  end if;

  select * into v_existing from public.event_crew_members
  where crew_id = p_crew_id and user_id = p_user_id
  for update;

  if found then
    if v_existing.removed_at is null then
      raise exception 'this user is already a member of the crew';
    end if;
    update public.event_crew_members
    set removed_at = null, member_type = p_member_type,
        checked_in_at = null, checked_in_by = null
    where crew_id = p_crew_id and user_id = p_user_id;
  else
    insert into public.event_crew_members (crew_id, event_id, user_id, member_type)
    values (p_crew_id, v_event.id, p_user_id, p_member_type);
  end if;
end;
$function$;

revoke all on function public.search_event_crew_candidates(uuid, text) from public;
grant execute on function public.search_event_crew_candidates(uuid, text) to authenticated;
revoke all on function public.add_event_crew_member(uuid, uuid, public.event_crew_member_type) from public;
grant execute on function public.add_event_crew_member(uuid, uuid, public.event_crew_member_type) to authenticated;

notify pgrst, 'reload schema';
