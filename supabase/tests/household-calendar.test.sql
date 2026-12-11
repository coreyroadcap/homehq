begin;

create extension if not exists pgtap with schema extensions;
set local search_path to public, extensions;
select plan(26);

insert into households(id, name, time_zone) values
  ('10000000-0000-4000-8000-000000000001', 'Fixture home', 'America/New_York'),
  ('10000000-0000-4000-8000-000000000002', 'Another fixture home', 'UTC');
insert into household_members(id, household_id, display_name, display_color, member_type) values
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'Another fixture member', '#112233', 'adult');

create function pg_temp.save_test_member() returns void language sql as $$
  select save_household_members('10000000-0000-4000-8000-000000000001', '[
    {"id":"20000000-0000-4000-8000-000000000001","display_name":"Fixture child","display_color":"#112233",
     "member_type":"child","show_on_dashboard":false,"allow_profile_switch":false,"active":true,
     "enable_availability":false,"enable_checkins":false,"enable_emotions":false,"enable_stickers":false,
     "enable_rocking_chair":false,"sort_order":0}
  ]'::jsonb);
$$;

create function pg_temp.event_data(p_title text, p_start text, p_end text, p_rule text, p_member uuid)
returns jsonb language sql as $$
  select jsonb_build_object('title', p_title, 'start_wall', p_start, 'end_wall', p_end,
    'time_zone', 'America/New_York', 'all_day', false, 'recurrence_rule', p_rule,
    'member_ids', jsonb_build_array(p_member));
$$;

set local role anon;

select is(
  initialize_household('Fixture bootstrap', 'UTC', '#112233'),
  initialize_household('Fixture repeated bootstrap', 'UTC', '#112233'),
  'Repeated setup reuses the local household'
);

select lives_ok('select pg_temp.save_test_member()', 'A hidden child can be saved');
select lives_ok('select pg_temp.save_test_member()', 'Saved member IDs can be retried');
select is((select count(*) from household_members where id = '20000000-0000-4000-8000-000000000001'), 1::bigint,
  'Resuming setup preserves one member record');
select is((select show_on_dashboard from household_members where id = '20000000-0000-4000-8000-000000000001'), false,
  'The child stays hidden from dashboard cards');
select throws_ok($query$select save_device('50000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001', 'Fixture browser', 'remember_last',
  '20000000-0000-4000-8000-000000000001')$query$,
  'P0001', 'Choose an active, switchable profile in this household.', 'A hidden non-switchable member cannot become a device profile');

select is(save_calendar_event('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001',
  pg_temp.event_data('Weekly fixture', '2026-03-01T09:30', '2026-03-01T10:30', 'FREQ=WEEKLY', '20000000-0000-4000-8000-000000000001'),
  'series'), '30000000-0000-4000-8000-000000000001'::uuid, 'A weekly event can include a hidden member');
select is((select count(*) from calendar_event_reminders where event_id = '30000000-0000-4000-8000-000000000001'), 0::bigint,
  'New events have no default reminder');
select is((select start_at from calendar_events where id = '30000000-0000-4000-8000-000000000001'),
  '2026-03-01T14:30:00Z'::timestamptz, 'Timed events store the correct instant');

select throws_ok($query$select save_calendar_event(
  '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002',
  pg_temp.event_data('Invalid fixture', '2026-03-01T09:30', '2026-03-01T10:30', null, '20000000-0000-4000-8000-000000000002'),
  'series')$query$, '23503', null, 'Cross-household event associations are rejected');
select is((select count(*) from calendar_events where id = '30000000-0000-4000-8000-000000000002'), 0::bigint,
  'Failed membership rolls back the event write');

select is(save_calendar_event('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000003',
  pg_temp.event_data('Moved fixture', '2026-03-09T11:00', '2026-03-09T12:00', 'FREQ=WEEKLY', '20000000-0000-4000-8000-000000000001'),
  'occurrence', '30000000-0000-4000-8000-000000000001', '2026-03-08T09:30'),
  '30000000-0000-4000-8000-000000000003'::uuid, 'A single occurrence can move after DST');
select is((select recurrence_rule from calendar_events where id = '30000000-0000-4000-8000-000000000003'),
  null::text, 'An edited occurrence does not start another series');

select is(save_calendar_event('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000004',
  pg_temp.event_data('Future fixture', '2026-03-08T09:30', '2026-03-08T10:30', 'FREQ=WEEKLY', '20000000-0000-4000-8000-000000000001'),
  'future', '30000000-0000-4000-8000-000000000001', '2026-03-08T09:30'),
  '30000000-0000-4000-8000-000000000004'::uuid, 'A future edit splits the series');
select is((select count(*) from calendar_events where id = '30000000-0000-4000-8000-000000000003'), 0::bigint,
  'The split replaces the selected individual override');
select is((select recurrence_stop from calendar_events where id = '30000000-0000-4000-8000-000000000001'),
  '2026-03-08T09:30'::timestamp, 'The old series ends before the selected occurrence');
select is(save_calendar_event('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000004',
  pg_temp.event_data('Future fixture', '2026-03-08T09:30', '2026-03-08T10:30', 'FREQ=WEEKLY', '20000000-0000-4000-8000-000000000001'),
  'future', '30000000-0000-4000-8000-000000000001', '2026-03-08T09:30'),
  '30000000-0000-4000-8000-000000000004'::uuid, 'Retrying the split returns the same series');

select is(save_calendar_event('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000005',
  '{"title":"All-day fixture","all_day":true,"time_zone":"America/New_York","start_wall":"2026-03-08T00:00",
    "end_wall":"2026-03-09T00:00","reminder_minutes":10}'::jsonb, 'series'),
  '30000000-0000-4000-8000-000000000005'::uuid, 'An all-day event and its explicit reminder can be saved');
select is((select end_date from calendar_events where id = '30000000-0000-4000-8000-000000000005'),
  '2026-03-09'::date, 'All-day end dates stay exclusive');
select is((select start_at from calendar_events where id = '30000000-0000-4000-8000-000000000005'),
  null::timestamptz, 'An all-day event has no timezone-dependent instant');
select is((select offset_minutes from calendar_event_reminders where event_id = '30000000-0000-4000-8000-000000000005'),
  10::smallint, 'An explicit reminder is saved');
select throws_ok($query$select delete_calendar_event('10000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000004', 'occurrence', '2026-03-09T09:30')$query$,
  'P0001', 'This occurrence is no longer part of the series.', 'An edit cannot create exceptions for non-occurrences');
select lives_ok($query$select delete_calendar_event('10000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000004', 'occurrence', '2026-03-15T09:30')$query$,
  'An individual occurrence can be canceled');
select is((select count(*) from calendar_event_exceptions where event_id = '30000000-0000-4000-8000-000000000004'
  and override_event_id is null), 1::bigint, 'An occurrence cancellation leaves a single exception');
select lives_ok($query$select delete_calendar_event('10000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000004', 'series')$query$,
  'A series can be deleted with its exceptions');
select is((select count(*) from calendar_event_exceptions where event_id = '30000000-0000-4000-8000-000000000004'),
  0::bigint, 'Removing the series removes its exceptions');

reset role;
select * from finish();
rollback;
