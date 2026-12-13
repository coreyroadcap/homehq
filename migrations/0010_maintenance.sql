-- Recurring maintenance (Phase 4, first part): routines that group recurring items, and a service log.
-- A routine is like a house project for upkeep: "Bathrooms" holds one item per bathroom, each on its own schedule,
-- so cleaning spreads out instead of piling onto one day. Dates are household-local 'YYYY-MM-DD'. No costs.

create table maintenance_groups (
  id text primary key,
  household_id text not null references households(id),
  title text not null check (length(trim(title)) between 1 and 80),
  notes text check (notes is null or length(notes) <= 2000),
  sort_order integer not null default 0,
  created_at text not null,
  updated_at text not null,
  unique (household_id, id)
);

create index maintenance_groups_household on maintenance_groups (household_id);

create table maintenance_items (
  id text primary key,
  household_id text not null,
  group_id text not null,
  title text not null check (length(trim(title)) between 1 and 120),
  notes text check (notes is null or length(notes) <= 2000),
  interval_count integer not null check (interval_count between 1 and 365),
  interval_unit text not null check (interval_unit in ('day', 'week', 'month')),
  -- from_done: next due counts from when it was actually done. fixed: keeps its own rhythm.
  cadence text not null default 'from_done' check (cadence in ('from_done', 'fixed')),
  -- null = no baseline yet, so nothing is due.
  next_due text check (next_due is null or length(next_due) = 10),
  last_done text check (last_done is null or length(last_done) = 10),
  sort_order integer not null default 0,
  created_at text not null,
  updated_at text not null,
  unique (household_id, id),
  foreign key (household_id, group_id) references maintenance_groups (household_id, id) on delete cascade
);

create index maintenance_items_group on maintenance_items (group_id);
create index maintenance_items_due on maintenance_items (household_id, next_due);

-- Service history. previous_* hold the item's dates before this entry, so the latest entry can be undone exactly.
create table maintenance_log (
  id text primary key,
  household_id text not null,
  item_id text not null,
  done_on text not null check (length(done_on) = 10),
  notes text check (notes is null or length(notes) <= 2000),
  done_by_member_id text references household_members(id) on delete set null,
  recorded_by text,
  previous_next_due text,
  previous_last_done text,
  created_at text not null,
  foreign key (household_id, item_id) references maintenance_items (household_id, id) on delete cascade
);

create index maintenance_log_item on maintenance_log (item_id, done_on);

-- Starter routines the owners asked for (2026-12-13). Only added when a household already exists.
-- One statement per row: D1 limits how many rows a compound SELECT may join.
insert into maintenance_groups (id, household_id, title, notes, sort_order, created_at, updated_at)
  select '8a2e0001-0000-4000-8000-000000000001', id, 'HVAC', null, 0, '2026-12-13T00:00:00.000Z', '2026-12-13T00:00:00.000Z'
  from households order by created_at, id limit 1;
insert into maintenance_groups (id, household_id, title, notes, sort_order, created_at, updated_at)
  select '8a2e0001-0000-4000-8000-000000000002', id, 'Bathrooms', 'One check per bathroom, each on its own day so cleaning spreads out.', 1, '2026-12-13T00:00:00.000Z', '2026-12-13T00:00:00.000Z'
  from households order by created_at, id limit 1;

-- All filters were changed in November 2026 (exact day unknown, so the 1st keeps it inside 3 months).
insert into maintenance_items (id, household_id, group_id, title, notes, interval_count, interval_unit, cadence, next_due, last_done, sort_order, created_at, updated_at)
  select '8a2e0002-0000-4000-8000-000000000001', household_id, id, 'Change air filters', '300-rated filters. Change all of them together, 3 months at most.', 3, 'month', 'from_done', '2027-02-01', '2026-11-01', 0, '2026-12-13T00:00:00.000Z', '2026-12-13T00:00:00.000Z'
  from maintenance_groups where id = '8a2e0001-0000-4000-8000-000000000001';
insert into maintenance_log (id, household_id, item_id, done_on, notes, recorded_by, previous_next_due, previous_last_done, created_at)
  select '8a2e0003-0000-4000-8000-000000000001', household_id, id, '2026-11-01', 'All filters changed in November 2026 (day approximate).', null, null, null, '2026-12-13T00:00:00.000Z'
  from maintenance_items where id = '8a2e0002-0000-4000-8000-000000000001';

-- Three bathrooms, weekly, first due on different days starting tomorrow (UTC) so they spread across the week.
insert into maintenance_items (id, household_id, group_id, title, notes, interval_count, interval_unit, cadence, next_due, last_done, sort_order, created_at, updated_at)
  select '8a2e0002-0000-4000-8000-000000000002', household_id, id, 'Primary bathroom', null, 1, 'week', 'from_done', date('now', '+1 day'), null, 0, '2026-12-13T00:00:00.000Z', '2026-12-13T00:00:00.000Z'
  from maintenance_groups where id = '8a2e0001-0000-4000-8000-000000000002';
insert into maintenance_items (id, household_id, group_id, title, notes, interval_count, interval_unit, cadence, next_due, last_done, sort_order, created_at, updated_at)
  select '8a2e0002-0000-4000-8000-000000000003', household_id, id, 'Kids'' bathroom', null, 1, 'week', 'from_done', date('now', '+3 days'), null, 1, '2026-12-13T00:00:00.000Z', '2026-12-13T00:00:00.000Z'
  from maintenance_groups where id = '8a2e0001-0000-4000-8000-000000000002';
insert into maintenance_items (id, household_id, group_id, title, notes, interval_count, interval_unit, cadence, next_due, last_done, sort_order, created_at, updated_at)
  select '8a2e0002-0000-4000-8000-000000000004', household_id, id, 'Half bath', null, 1, 'week', 'from_done', date('now', '+5 days'), null, 2, '2026-12-13T00:00:00.000Z', '2026-12-13T00:00:00.000Z'
  from maintenance_groups where id = '8a2e0001-0000-4000-8000-000000000002';
