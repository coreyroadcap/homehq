-- Return home after five minutes idle becomes a per-profile choice. On by default, which keeps today's behavior.
alter table household_members add column return_home_when_idle integer not null default 1
  check (return_home_when_idle in (0, 1));
