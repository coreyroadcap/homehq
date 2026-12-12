-- Home location for the live forecast, and the last forecast fetched for each household.
alter table households add column location_name text check (location_name is null or length(trim(location_name)) between 1 and 120);
alter table households add column latitude real check (latitude is null or latitude between -90 and 90);
alter table households add column longitude real check (longitude is null or longitude between -180 and 180);

create table weather_cache (
  household_id text primary key references households(id),
  latitude real not null,
  longitude real not null,
  time_zone text not null,
  fetched_at text not null,
  payload text not null
);
