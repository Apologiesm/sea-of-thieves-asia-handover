-- Guardian/Staff people search. The role screen used to load only the 200
-- newest profiles and filter in the browser, so older Pirates could not be
-- found. Search is now server-side across display name, Sea of Thieves
-- gamertag, and Discord username. A Guardian may also paste an exact Discord
-- ID; the ID is never returned. Email addresses and Discord emails are never
-- selected.

begin;

drop function if exists public.search_people_for_roles(text, integer);

create function public.search_people_for_roles(
  p_query text,
  p_limit integer default 25
)
returns table (
  id uuid,
  display_name text,
  avatar_url text,
  sot_gamertag text,
  discord_username text,
  has_discord boolean,
  roles text[]
)
language plpgsql
stable
security definer
set search_path = public, auth
as $function$
declare
  v_query text := btrim(coalesce(p_query, ''));
  v_is_owner boolean := public.is_owner_role();
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 50);
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'staff access required';
  end if;

  if char_length(v_query) < 2 then
    return;
  end if;
  if char_length(v_query) > 64 then
    v_query := left(v_query, 64);
  end if;

  return query
  select
    p.id,
    coalesce(nullif(p.display_name, ''), 'Pirate')::text,
    p.avatar_url,
    nullif(p.sot_gamertag, '')::text,
    nullif(coalesce(u.raw_user_meta_data ->> 'global_name', u.raw_user_meta_data ->> 'user_name'), '')::text,
    coalesce(u.raw_app_meta_data ->> 'provider', '') = 'discord'
      or (u.raw_user_meta_data ? 'provider_id'),
    coalesce(
      (
        select array_agg(ur.role::text order by ur.role::text)
        from public.user_roles ur
        where ur.user_id = p.id
      ),
      array['member']::text[]
    )
  from public.profiles p
  left join auth.users u on u.id = p.id
  where position(lower(v_query) in lower(coalesce(p.display_name, ''))) > 0
     or position(lower(v_query) in lower(coalesce(p.sot_gamertag, ''))) > 0
     or position(lower(v_query) in lower(coalesce(u.raw_user_meta_data ->> 'user_name', ''))) > 0
     or position(lower(v_query) in lower(coalesce(u.raw_user_meta_data ->> 'global_name', ''))) > 0
     or (v_is_owner and p.discord_id = v_query)
  order by p.created_at desc, p.id
  limit v_limit;
end;
$function$;

revoke all on function public.search_people_for_roles(text, integer) from public, anon;
grant execute on function public.search_people_for_roles(text, integer) to authenticated;

notify pgrst, 'reload schema';

commit;
