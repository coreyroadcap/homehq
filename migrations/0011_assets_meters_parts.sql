-- Maintenance part 2: assets (house systems, vehicles, equipment), meter readings and usage logs,
-- usage-based intervals combined with dates (whichever comes first), and parts per maintenance item. No costs.

create table assets (
  id text primary key,
  household_id text not null references households(id),
  name text not null check (length(trim(name)) between 1 and 80),
  category text not null default 'house_system'
    check (category in ('house_system', 'appliance', 'vehicle', 'equipment', 'other')),
  location text check (location is null or length(location) <= 80),
  make_model text check (make_model is null or length(make_model) <= 120),
  serial text check (serial is null or length(serial) <= 80),
  -- Specs, sizes, manuals, anything worth remembering.
  notes text check (notes is null or length(notes) <= 4000),
  -- What its meter counts, if anything: a vehicle's miles or a mower's hours.
  meter_unit text check (meter_unit is null or meter_unit in ('miles', 'km', 'hours')),
  sort_order integer not null default 0,
  created_at text not null,
  updated_at text not null,
  unique (household_id, id)
);

create index assets_household on assets (household_id);

-- kind 'reading': the meter showed this value. kind 'usage': this much was used (e.g. 1.5 mower hours, no meter).
create table meter_readings (
  id text primary key,
  household_id text not null,
  asset_id text not null,
  read_on text not null check (length(read_on) = 10),
  kind text not null default 'reading' check (kind in ('reading', 'usage')),
  value real not null check (value >= 0 and value < 10000000),
  notes text check (notes is null or length(notes) <= 500),
  recorded_by text,
  created_at text not null,
  foreign key (household_id, asset_id) references assets (household_id, id) on delete cascade
);

create index meter_readings_asset on meter_readings (asset_id, read_on);

-- An item can belong to an asset and also repeat by usage (every N miles or hours), whichever comes first.
alter table maintenance_items add column asset_id text references assets (id) on delete set null;
alter table maintenance_items add column usage_interval real check (usage_interval is null or usage_interval > 0);
-- The meter at the last service; null = usage baseline unknown, so usage never makes it due.
alter table maintenance_items add column last_done_meter real;

alter table maintenance_log add column meter_value real;
alter table maintenance_log add column meter_reading_id text;
alter table maintenance_log add column previous_last_done_meter real;

create index maintenance_items_asset on maintenance_items (asset_id);

-- Supplies for one maintenance item. Readiness resets to not_sure after each service.
create table maintenance_parts (
  id text primary key,
  household_id text not null,
  item_id text not null,
  name text not null check (length(trim(name)) between 1 and 120),
  spec text check (spec is null or length(spec) <= 200),
  link text check (link is null or (length(link) <= 500 and (link like 'https://%' or link like 'http://%'))),
  readiness text not null default 'not_sure' check (readiness in ('not_sure', 'on_hand', 'need_to_buy')),
  sort_order integer not null default 0,
  created_at text not null,
  updated_at text not null,
  foreign key (household_id, item_id) references maintenance_items (household_id, id) on delete cascade
);

create index maintenance_parts_item on maintenance_parts (item_id);

-- Starter data (2026-12-13): the HVAC system as an asset, holding the air filter item and its filters as a part.
insert into assets (id, household_id, name, category, notes, created_at, updated_at)
  select '8a2e0004-0000-4000-8000-000000000001', household_id, 'HVAC / heat pump', 'house_system', null, '2026-12-13T00:00:00.000Z', '2026-12-13T00:00:00.000Z'
  from maintenance_items where id = '8a2e0002-0000-4000-8000-000000000001';
update maintenance_items set asset_id = '8a2e0004-0000-4000-8000-000000000001'
  where id = '8a2e0002-0000-4000-8000-000000000001'
  and exists (select 1 from assets where id = '8a2e0004-0000-4000-8000-000000000001');
insert into maintenance_parts (id, household_id, item_id, name, spec, created_at, updated_at)
  select '8a2e0005-0000-4000-8000-000000000001', household_id, id, 'Air filters', '300-rated. Add the sizes here.', '2026-12-13T00:00:00.000Z', '2026-12-13T00:00:00.000Z'
  from maintenance_items where id = '8a2e0002-0000-4000-8000-000000000001';
