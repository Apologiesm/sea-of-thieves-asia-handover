-- Public-readiness: event regions are the seven public sailing regions.
-- Existing records are mapped to the closest current region before the
-- constraint is added; values that cannot be mapped are cleared rather than
-- keeping an option the form can no longer represent.

begin;

update public.events
set region = case
  when region is null then null
  when lower(btrim(region)) in ('asia', 'south asia', 'southeast asia', 'east asia', 'central asia') then 'Asia'
  when lower(btrim(region)) = 'central america' then 'Central America'
  when lower(btrim(region)) = 'europe' then 'Europe'
  when lower(btrim(region)) = 'middle east' then 'Middle East'
  when lower(btrim(region)) = 'north america' then 'North America'
  when lower(btrim(region)) in ('pacific', 'oceania', 'australasia') then 'Pacific'
  when lower(btrim(region)) = 'south america' then 'South America'
  when lower(btrim(region)) like '%central america%' then 'Central America'
  when lower(btrim(region)) like '%south america%' then 'South America'
  when lower(btrim(region)) like '%north america%' then 'North America'
  when lower(btrim(region)) like '%middle east%' then 'Middle East'
  when lower(btrim(region)) like '%europe%' then 'Europe'
  when lower(btrim(region)) like '%pacific%' or lower(btrim(region)) like '%oceania%' then 'Pacific'
  when lower(btrim(region)) like '%asia%' then 'Asia'
  else null
end;

alter table public.events drop constraint if exists event_region_allowed;
alter table public.events add constraint event_region_allowed check (
  region is null or region in (
    'Asia',
    'Central America',
    'Europe',
    'Middle East',
    'North America',
    'Pacific',
    'South America'
  )
);

commit;
