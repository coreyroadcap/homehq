-- Seasonal maintenance: an item can come due in chosen months every year (e.g. April and October)
-- instead of every N days/weeks/months. season_months is a comma list of month numbers ('4,10'); null = interval schedule.
-- season_day is the day of the month it comes due (clamped to short months).
alter table maintenance_items add column season_months text
  check (season_months is null or (length(season_months) between 1 and 26 and season_months not glob '*[^0-9,]*'));
alter table maintenance_items add column season_day integer check (season_day is null or season_day between 1 and 31);
