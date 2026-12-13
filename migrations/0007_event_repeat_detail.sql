-- Richer repeat rules (every N weeks, chosen weekdays, "2nd Tuesday" monthly).
-- recurrence_rule keeps its original check (plain FREQ only), so existing events are untouched
-- and no table rebuild is needed; the extra RRULE parts live here, validated by the Worker.
alter table calendar_events add column recurrence_detail text check (
  recurrence_detail is null or (recurrence_rule is not null and length(recurrence_detail) <= 120)
);
