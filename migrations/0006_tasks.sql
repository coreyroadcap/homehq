-- Phase 3: tasks planned weekly.
-- A task with no week_start is in the backlog. A task with a week_start is committed to that Sunday–Saturday week,
-- optionally on one day of it. Subtasks (parent_id set) belong to their parent, one level deep, and complete on their own.
-- Dates are household-local 'YYYY-MM-DD'; instants are ISO 8601 UTC.

create table tasks (
  id text primary key,
  household_id text not null references households(id),
  parent_id text,
  title text not null check (length(trim(title)) between 1 and 200),
  notes text check (notes is null or length(notes) <= 4000),
  owner_member_id text,
  status text not null default 'open' check (status in ('open', 'done', 'dropped')),
  week_start text check (week_start is null or length(week_start) = 10),
  day text check (day is null or (week_start is not null and day >= week_start and length(day) = 10)),
  sort_order integer not null default 0,
  completed_at text,
  completed_by text,
  created_at text not null,
  created_by text,
  updated_at text not null,
  unique (household_id, id),
  check (status = 'done' or (completed_at is null and completed_by is null)),
  check (parent_id is null or (week_start is null and day is null)),
  foreign key (household_id, parent_id) references tasks (household_id, id) on delete cascade,
  foreign key (household_id, owner_member_id) references household_members (household_id, id)
);

create index tasks_household on tasks (household_id, status);
create index tasks_parent on tasks (parent_id);

-- One row per week a task was committed to. Rows are kept when a task moves on, so planning history survives.
-- planned = 1 when the task was committed by the end of the week's Sunday, household time (the weekly planned/unplanned cutoff).
-- outcome stays null while the commitment is current; otherwise it says how that week ended for the task.
create table task_commitments (
  household_id text not null,
  task_id text not null,
  week_start text not null check (length(week_start) = 10),
  committed_at text not null,
  planned integer not null check (planned in (0, 1)),
  outcome text check (outcome is null or outcome in ('done', 'moved', 'backlog', 'dropped')),
  decided_at text,
  decided_by text,
  primary key (task_id, week_start),
  foreign key (household_id, task_id) references tasks (household_id, id) on delete cascade
);

create index task_commitments_week on task_commitments (household_id, week_start);
