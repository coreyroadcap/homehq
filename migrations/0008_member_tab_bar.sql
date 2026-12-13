-- Each profile picks the four pages on the phone's bottom tab bar; everything else goes under More.
-- Null means the default (Home, Calendar, Tasks, Weather). Stored as a comma-separated list of page keys.
alter table household_members add column tab_bar text;
