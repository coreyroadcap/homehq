create schema if not exists homehq_private;

create table public.calendar_events (
  id uuid primary key,
  household_id uuid not null references public.households(id),
  title text not null check (length(trim(title)) between 1 and 160),
  description text check (length(description) <= 4000),
  location text check (length(location) <= 240),
  all_day boolean not null,
  start_wall timestamp not null,
  end_wall timestamp not null,
  start_at timestamptz,
  end_at timestamptz,
  start_date date generated always as (start_wall::date) stored,
  end_date date generated always as (end_wall::date + case when end_wall::time = time '00:00' then 0 else 1 end) stored,
  time_zone text not null,
  color text check (color ~ '^#[0-9a-fA-F]{6}$'),
  recurrence_rule text check (recurrence_rule in ('FREQ=DAILY', 'FREQ=WEEKLY', 'FREQ=MONTHLY', 'FREQ=YEARLY')),
  recurrence_stop timestamp,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, id),
  foreign key (household_id, created_by) references public.household_members(household_id, id),
  check (end_wall > start_wall),
  check (
    (all_day and start_at is null and end_at is null and start_wall::time = time '00:00' and end_wall::time = time '00:00')
    or (not all_day and start_at is not null and end_at is not null and end_at > start_at)
  ),
  check (recurrence_stop is null or (recurrence_rule is not null and recurrence_stop >= start_wall))
);
create index calendar_events_household_dates_idx on public.calendar_events(household_id, start_wall, id);

create table public.calendar_event_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  event_id uuid not null,
  member_id uuid not null,
  unique (event_id, member_id),
  foreign key (household_id, event_id) references public.calendar_events(household_id, id) on delete cascade,
  foreign key (household_id, member_id) references public.household_members(household_id, id)
);
create index calendar_event_members_member_idx on public.calendar_event_members(household_id, member_id);

create table public.calendar_event_reminders (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  event_id uuid not null unique,
  offset_minutes smallint not null check (offset_minutes between 0 and 10080),
  foreign key (household_id, event_id) references public.calendar_events(household_id, id) on delete cascade
);

create table public.calendar_event_exceptions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  event_id uuid not null,
  original_start timestamp not null,
  override_event_id uuid unique,
  unique (event_id, original_start),
  constraint calendar_event_exceptions_series_fk
    foreign key (household_id, event_id) references public.calendar_events(household_id, id) on delete cascade,
  constraint calendar_event_exceptions_override_fk
    foreign key (household_id, override_event_id) references public.calendar_events(household_id, id),
  check (event_id is distinct from override_event_id)
);

create function homehq_private.is_occurrence(
  p_event public.calendar_events, p_occurrence timestamp
)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    p_occurrence >= p_event.start_wall
    and (p_event.recurrence_stop is null or p_occurrence < p_event.recurrence_stop)
    and p_occurrence::time = p_event.start_wall::time
    and case p_event.recurrence_rule
      when 'FREQ=DAILY' then true
      when 'FREQ=WEEKLY' then (p_occurrence::date - p_event.start_date) % 7 = 0
      when 'FREQ=MONTHLY' then extract(day from p_occurrence) = extract(day from p_event.start_wall)
      when 'FREQ=YEARLY' then extract(month from p_occurrence) = extract(month from p_event.start_wall)
        and extract(day from p_occurrence) = extract(day from p_event.start_wall)
      else false
    end,
    false
  );
$$;

create function homehq_private.write_event(
  p_id uuid, p_household_id uuid, p_data jsonb, p_stop timestamp, p_created_by uuid
)
returns void language plpgsql set search_path = '' as $$
declare
  v_start timestamp := (p_data->>'start_wall')::timestamp;
  v_end timestamp := (p_data->>'end_wall')::timestamp;
  v_all_day boolean := (p_data->>'all_day')::boolean;
  v_zone text := p_data->>'time_zone';
begin
  if not exists (select from pg_catalog.pg_timezone_names where name = v_zone) then
    raise exception 'Choose a valid event time zone.';
  end if;

  insert into public.calendar_events(id, household_id, title, description, location, all_day,
    start_wall, end_wall, start_at, end_at, time_zone, color, recurrence_rule, recurrence_stop, created_by)
  values (p_id, p_household_id, trim(p_data->>'title'), nullif(trim(p_data->>'description'), ''),
    nullif(trim(p_data->>'location'), ''), v_all_day, v_start, v_end,
    case when not v_all_day then v_start at time zone v_zone end,
    case when not v_all_day then v_end at time zone v_zone end,
    v_zone, nullif(p_data->>'color', ''), nullif(p_data->>'recurrence_rule', ''), p_stop, p_created_by)
  on conflict (id) do update set title = excluded.title, description = excluded.description,
    location = excluded.location, all_day = excluded.all_day, start_wall = excluded.start_wall,
    end_wall = excluded.end_wall, start_at = excluded.start_at, end_at = excluded.end_at,
    time_zone = excluded.time_zone, color = excluded.color, recurrence_rule = excluded.recurrence_rule,
    recurrence_stop = excluded.recurrence_stop, updated_at = clock_timestamp()
  where public.calendar_events.household_id = excluded.household_id;
  if not found then raise exception 'The event belongs to a different household.'; end if;

  delete from public.calendar_event_members where event_id = p_id;
  insert into public.calendar_event_members(household_id, event_id, member_id)
    select distinct p_household_id, p_id, value::uuid
    from jsonb_array_elements_text(coalesce(p_data->'member_ids', '[]'::jsonb));
  delete from public.calendar_event_reminders where event_id = p_id;
  if p_data->>'reminder_minutes' is not null then
    insert into public.calendar_event_reminders(household_id, event_id, offset_minutes)
      values (p_household_id, p_id, (p_data->>'reminder_minutes')::smallint);
  end if;
end;
$$;

create or replace function public.save_calendar_event(
  p_household_id uuid, p_new_id uuid, p_data jsonb, p_scope text,
  p_event_id uuid default null, p_occurrence timestamp default null, p_created_by uuid default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_event public.calendar_events;
  v_override uuid;
  v_start timestamp := (p_data->>'start_wall')::timestamp;
  v_rule text := nullif(p_data->>'recurrence_rule', '');
  v_zone text := p_data->>'time_zone';
  v_stop timestamp;
begin
  if p_event_id is null then
    perform homehq_private.write_event(p_new_id, p_household_id, p_data, null, p_created_by);
    return p_new_id;
  end if;

  select * into v_event from public.calendar_events
    where id = p_event_id and household_id = p_household_id for update;
  if not found then raise exception 'This event is no longer available.'; end if;
  if p_scope = 'future' and v_event.recurrence_stop = p_occurrence
    and exists (select from public.calendar_events where id = p_new_id and household_id = p_household_id)
  then return p_new_id; end if;
  if p_scope in ('occurrence', 'future') and not homehq_private.is_occurrence(v_event, p_occurrence) then
    raise exception 'This occurrence is no longer part of the series.';
  end if;

  case p_scope
    when 'occurrence' then
      select override_event_id into v_override from public.calendar_event_exceptions
        where event_id = p_event_id and original_start = p_occurrence;
      v_override := coalesce(v_override, p_new_id);
      perform homehq_private.write_event(v_override, p_household_id, p_data - 'recurrence_rule', null, p_created_by);
      insert into public.calendar_event_exceptions(household_id, event_id, original_start, override_event_id)
        values (p_household_id, p_event_id, p_occurrence, v_override)
        on conflict (event_id, original_start) do update set override_event_id = excluded.override_event_id;
      return v_override;
    when 'future' then
      v_stop := case when v_rule is not null and v_event.recurrence_stop > v_start then v_event.recurrence_stop end;
      perform homehq_private.write_event(p_new_id, p_household_id, p_data, v_stop, p_created_by);
      update public.calendar_events set recurrence_stop = p_occurrence, updated_at = clock_timestamp()
        where id = p_event_id;
      with replaced as (
        delete from public.calendar_event_exceptions where event_id = p_event_id and original_start = p_occurrence
        returning override_event_id
      )
      delete from public.calendar_events where id in (select override_event_id from replaced);
      if v_rule = v_event.recurrence_rule and v_start = p_occurrence and v_zone = v_event.time_zone then
        update public.calendar_event_exceptions set event_id = p_new_id
          where event_id = p_event_id and original_start >= p_occurrence;
      else
        -- Keep individually edited events as standalone events if their anchors change.
        delete from public.calendar_event_exceptions where event_id = p_event_id and original_start >= p_occurrence;
      end if;
      return p_new_id;
    when 'series' then
      if v_start <> v_event.start_wall or v_rule is distinct from v_event.recurrence_rule or v_zone <> v_event.time_zone then
        delete from public.calendar_event_exceptions where event_id = p_event_id;
      end if;
      v_stop := case when v_rule is not null and v_event.recurrence_stop >= v_start then v_event.recurrence_stop end;
      perform homehq_private.write_event(p_event_id, p_household_id, p_data, v_stop, p_created_by);
      return p_event_id;
    else
      raise exception 'Choose how much of the series to edit.';
  end case;
end;
$$;

create or replace function public.delete_calendar_event(
  p_household_id uuid, p_event_id uuid, p_scope text, p_occurrence timestamp default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_event public.calendar_events;
begin
  select * into v_event from public.calendar_events
    where id = p_event_id and household_id = p_household_id for update;
  if not found then return; end if;
  if p_scope = 'future' and v_event.recurrence_stop = p_occurrence then return; end if;
  if p_scope in ('occurrence', 'future') and not homehq_private.is_occurrence(v_event, p_occurrence) then
    raise exception 'This occurrence is no longer part of the series.';
  end if;

  case p_scope
    when 'occurrence' then
      with removed as (
        delete from public.calendar_event_exceptions where event_id = p_event_id and original_start = p_occurrence
        returning override_event_id
      )
      delete from public.calendar_events where id in (select override_event_id from removed);
      insert into public.calendar_event_exceptions(household_id, event_id, original_start)
        values (p_household_id, p_event_id, p_occurrence);
    when 'future' then
      with removed as (
        delete from public.calendar_event_exceptions where event_id = p_event_id and original_start >= p_occurrence
        returning override_event_id
      )
      delete from public.calendar_events where id in (select override_event_id from removed);
      update public.calendar_events set recurrence_stop = p_occurrence, updated_at = clock_timestamp() where id = p_event_id;
    when 'series' then
      with removed as (
        delete from public.calendar_event_exceptions where event_id = p_event_id returning override_event_id
      )
      delete from public.calendar_events where id in (select override_event_id from removed);
      delete from public.calendar_events where id = p_event_id;
    else
      raise exception 'Choose how much of the series to delete.';
  end case;
end;
$$;

grant select on public.calendar_events, public.calendar_event_members,
  public.calendar_event_exceptions, public.calendar_event_reminders to anon;
revoke execute on function public.save_calendar_event(uuid, uuid, jsonb, text, uuid, timestamp, uuid),
  public.delete_calendar_event(uuid, uuid, text, timestamp) from public;
grant execute on function public.save_calendar_event(uuid, uuid, jsonb, text, uuid, timestamp, uuid),
  public.delete_calendar_event(uuid, uuid, text, timestamp) to anon;
