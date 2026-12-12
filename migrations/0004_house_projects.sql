-- House projects: bigger one-off jobs on the house (remodels, repairs, upgrades), separate from routine maintenance.
-- target is either a date 'YYYY-MM-DD' or a season 'YYYY-spring' / 'YYYY-summer' / 'YYYY-fall' / 'YYYY-winter'
-- (winter YYYY means December YYYY to February YYYY+1).

create table house_projects (
  id text primary key,
  household_id text not null references households(id),
  title text not null check (length(trim(title)) between 1 and 120),
  priority text not null default 'must' check (priority in ('must', 'optional', 'dream')),
  status text not null default 'not_started'
    check (status in ('not_started', 'scheduled', 'in_progress', 'on_hold', 'done')),
  target text check (
    target is null
    or (length(target) = 10 and target glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
    or (substr(target, 1, 4) glob '[0-9][0-9][0-9][0-9]'
      and substr(target, 5) in ('-spring', '-summer', '-fall', '-winter'))
  ),
  notes text check (notes is null or length(notes) <= 2000),
  completed_at text,
  created_at text not null,
  updated_at text not null,
  updated_by text,
  unique (household_id, id)
);

create index house_projects_household on house_projects (household_id);

-- "project_id can't really start until depends_on_id is done". Both projects belong to the same household.
create table house_project_dependencies (
  household_id text not null,
  project_id text not null,
  depends_on_id text not null,
  primary key (project_id, depends_on_id),
  check (project_id <> depends_on_id),
  foreign key (household_id, project_id) references house_projects (household_id, id) on delete cascade,
  foreign key (household_id, depends_on_id) references house_projects (household_id, id) on delete cascade
);

create index house_project_dependencies_depends_on on house_project_dependencies (depends_on_id);

-- Starter list the owners asked for (2026-12-12). Only added when a household already exists.
-- One statement per row: D1 limits how many rows a compound SELECT may join.
insert into house_projects (id, household_id, title, priority, status, notes, created_at, updated_at)
  select '7c1e0001-0000-4000-8000-000000000001', id, 'Finish the kids'' bathroom', 'must', 'in_progress', null, '2026-12-12T00:00:00.000Z', '2026-12-12T00:00:00.000Z'
  from households order by created_at, id limit 1;
insert into house_projects (id, household_id, title, priority, status, notes, created_at, updated_at)
  select '7c1e0001-0000-4000-8000-000000000002', id, 'Hot water heater', 'must', 'not_started', null, '2026-12-12T00:00:00.000Z', '2026-12-12T00:00:00.000Z'
  from households order by created_at, id limit 1;
insert into house_projects (id, household_id, title, priority, status, notes, created_at, updated_at)
  select '7c1e0001-0000-4000-8000-000000000003', id, 'Vanity in the half bath', 'must', 'not_started', 'Do this before the floors.', '2026-12-12T00:00:00.000Z', '2026-12-12T00:00:00.000Z'
  from households order by created_at, id limit 1;
insert into house_projects (id, household_id, title, priority, status, notes, created_at, updated_at)
  select '7c1e0001-0000-4000-8000-000000000004', id, 'Floors', 'must', 'not_started', 'Added so the half bath vanity can come first. Rename or change the priority as needed.', '2026-12-12T00:00:00.000Z', '2026-12-12T00:00:00.000Z'
  from households order by created_at, id limit 1;
insert into house_projects (id, household_id, title, priority, status, notes, created_at, updated_at)
  select '7c1e0001-0000-4000-8000-000000000005', id, 'Close off the 3rd floor', 'must', 'not_started', null, '2026-12-12T00:00:00.000Z', '2026-12-12T00:00:00.000Z'
  from households order by created_at, id limit 1;
insert into house_projects (id, household_id, title, priority, status, notes, created_at, updated_at)
  select '7c1e0001-0000-4000-8000-000000000006', id, 'Barn doors in the master', 'must', 'not_started', null, '2026-12-12T00:00:00.000Z', '2026-12-12T00:00:00.000Z'
  from households order by created_at, id limit 1;
insert into house_projects (id, household_id, title, priority, status, notes, created_at, updated_at)
  select '7c1e0001-0000-4000-8000-000000000007', id, 'Kitchen designer meeting', 'must', 'not_started', null, '2026-12-12T00:00:00.000Z', '2026-12-12T00:00:00.000Z'
  from households order by created_at, id limit 1;
insert into house_projects (id, household_id, title, priority, status, notes, created_at, updated_at)
  select '7c1e0001-0000-4000-8000-000000000008', id, 'Master bath remodel', 'optional', 'not_started', null, '2026-12-12T00:00:00.000Z', '2026-12-12T00:00:00.000Z'
  from households order by created_at, id limit 1;
insert into house_projects (id, household_id, title, priority, status, notes, created_at, updated_at)
  select '7c1e0001-0000-4000-8000-000000000009', id, 'Kitchen remodel', 'optional', 'not_started', null, '2026-12-12T00:00:00.000Z', '2026-12-12T00:00:00.000Z'
  from households order by created_at, id limit 1;
insert into house_project_dependencies (household_id, project_id, depends_on_id)
  select household_id, '7c1e0001-0000-4000-8000-000000000004', id from house_projects where id = '7c1e0001-0000-4000-8000-000000000003';
insert into house_project_dependencies (household_id, project_id, depends_on_id)
  select household_id, '7c1e0001-0000-4000-8000-000000000009', id from house_projects where id = '7c1e0001-0000-4000-8000-000000000007';
