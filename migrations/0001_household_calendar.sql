-- HomeHQ schema for Cloudflare D1 (SQLite). Ported from the Phase 2 PostgreSQL migrations.
-- Identifiers are UUID text. Booleans are 0/1. Wall-clock times are 'YYYY-MM-DDTHH:MM:SS';
-- instants are ISO-8601 UTC strings.

create table households (
  id text primary key,
  name text not null check (length(trim(name)) between 1 and 100),
  time_zone text not null,
  event_color text not null default '#14654c'
    check (length(event_color) = 7 and substr(event_color, 1, 1) = '#' and substr(event_color, 2) not glob '*[^0-9a-fA-F]*'),
  setup_step integer not null default 1 check (setup_step between 1 and 4),
  created_at text not null
);

create table household_members (
  id text primary key,
  household_id text not null references households(id),
  display_name text not null check (length(trim(display_name)) between 1 and 80),
  member_type text not null check (member_type in ('adult', 'child')),
  display_color text not null
    check (length(display_color) = 7 and substr(display_color, 1, 1) = '#' and substr(display_color, 2) not glob '*[^0-9a-fA-F]*'),
  show_on_dashboard integer not null default 1 check (show_on_dashboard in (0, 1)),
  allow_profile_switch integer not null default 1 check (allow_profile_switch in (0, 1)),
  enable_availability integer not null default 0 check (enable_availability in (0, 1)),
  enable_checkins integer not null default 0 check (enable_checkins in (0, 1)),
  enable_emotions integer not null default 0 check (enable_emotions in (0, 1)),
  enable_stickers integer not null default 0 check (enable_stickers in (0, 1)),
  enable_rocking_chair integer not null default 0 check (enable_rocking_chair in (0, 1)),
  rocking_chair_minutes integer check (rocking_chair_minutes between 1 and 60),
  active integer not null default 1 check (active in (0, 1)),
  sort_order integer not null default 0 check (sort_order >= 0),
  unique (household_id, id),
  check (member_type = 'adult' or (not enable_availability and not enable_checkins)),
  check (member_type = 'child' or (not enable_emotions and not enable_stickers and not enable_rocking_chair)),
  check (not enable_rocking_chair or rocking_chair_minutes is not null)
);

create table devices (
  id text primary key,
  household_id text not null references households(id),
  name text not null check (length(trim(name)) between 1 and 80),
  default_member_id text,
  active_member_id text,
  profile_behavior text not null default 'remember_last'
    check (profile_behavior in ('remember_last', 'return_to_default')),
  foreign key (household_id, default_member_id) references household_members(household_id, id),
  foreign key (household_id, active_member_id) references household_members(household_id, id)
);

create table calendar_events (
  id text primary key,
  household_id text not null references households(id),
  title text not null check (length(trim(title)) between 1 and 160),
  description text check (length(description) <= 4000),
  location text check (length(location) <= 240),
  all_day integer not null check (all_day in (0, 1)),
  start_wall text not null,
  end_wall text not null,
  start_at text,
  end_at text,
  start_date text generated always as (substr(start_wall, 1, 10)) stored,
  end_date text generated always as (
    case when substr(end_wall, 12) = '00:00:00' then substr(end_wall, 1, 10)
    else date(substr(end_wall, 1, 10), '+1 day') end
  ) stored,
  time_zone text not null,
  color text check (length(color) = 7 and substr(color, 1, 1) = '#' and substr(color, 2) not glob '*[^0-9a-fA-F]*'),
  recurrence_rule text check (recurrence_rule in ('FREQ=DAILY', 'FREQ=WEEKLY', 'FREQ=MONTHLY', 'FREQ=YEARLY')),
  recurrence_stop text,
  created_by text,
  created_at text not null,
  updated_at text not null,
  unique (household_id, id),
  foreign key (household_id, created_by) references household_members(household_id, id),
  check (end_wall > start_wall),
  check (
    (all_day and start_at is null and end_at is null
      and substr(start_wall, 12) = '00:00:00' and substr(end_wall, 12) = '00:00:00')
    or (not all_day and start_at is not null and end_at is not null and end_at > start_at)
  ),
  check (recurrence_stop is null or (recurrence_rule is not null and recurrence_stop >= start_wall))
);
create index calendar_events_household_dates_idx on calendar_events(household_id, start_wall, id);

create table calendar_event_members (
  household_id text not null,
  event_id text not null,
  member_id text not null,
  primary key (event_id, member_id),
  foreign key (household_id, event_id) references calendar_events(household_id, id) on delete cascade,
  foreign key (household_id, member_id) references household_members(household_id, id)
);
create index calendar_event_members_member_idx on calendar_event_members(household_id, member_id);

create table calendar_event_reminders (
  household_id text not null,
  event_id text primary key,
  offset_minutes integer not null check (offset_minutes between 0 and 10080),
  foreign key (household_id, event_id) references calendar_events(household_id, id) on delete cascade
);

create table calendar_event_exceptions (
  household_id text not null,
  event_id text not null,
  original_start text not null,
  override_event_id text unique,
  primary key (event_id, original_start),
  foreign key (household_id, event_id) references calendar_events(household_id, id) on delete cascade,
  foreign key (household_id, override_event_id) references calendar_events(household_id, id),
  check (override_event_id is null or event_id <> override_event_id)
);
