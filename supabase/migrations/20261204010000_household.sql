create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  time_zone text not null,
  event_color text not null default '#14654c' check (event_color ~ '^#[0-9a-fA-F]{6}$'),
  setup_step smallint not null default 1 check (setup_step between 1 and 4),
  created_at timestamptz not null default now()
);

create table public.household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id),
  display_name text not null check (length(trim(display_name)) between 1 and 80),
  member_type text not null check (member_type in ('adult', 'child')),
  display_color text not null check (display_color ~ '^#[0-9a-fA-F]{6}$'),
  show_on_dashboard boolean not null default true,
  allow_profile_switch boolean not null default true,
  enable_availability boolean not null default false,
  enable_checkins boolean not null default false,
  enable_emotions boolean not null default false,
  enable_stickers boolean not null default false,
  enable_rocking_chair boolean not null default false,
  rocking_chair_minutes smallint check (rocking_chair_minutes between 1 and 60),
  active boolean not null default true,
  sort_order integer not null default 0 check (sort_order >= 0),
  unique (household_id, id),
  check (member_type = 'adult' or (not enable_availability and not enable_checkins)),
  check (member_type = 'child' or (not enable_emotions and not enable_stickers and not enable_rocking_chair)),
  check (not enable_rocking_chair or rocking_chair_minutes is not null)
);

create table public.devices (
  id uuid primary key,
  household_id uuid not null references public.households(id),
  name text not null check (length(trim(name)) between 1 and 80),
  default_member_id uuid,
  active_member_id uuid,
  profile_behavior text not null default 'remember_last'
    check (profile_behavior in ('remember_last', 'return_to_default')),
  foreign key (household_id, default_member_id) references public.household_members(household_id, id),
  foreign key (household_id, active_member_id) references public.household_members(household_id, id)
);

-- The private local install has a single setup entry point. Serialize initial
-- creation so that two displays starting setup together share the same record.
create function public.initialize_household(p_name text, p_time_zone text, p_event_color text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  household_id uuid;
begin
  perform pg_advisory_xact_lock(1568072681);
  select id into household_id from public.households order by created_at, id limit 1;
  if household_id is not null then return household_id; end if;
  if not exists (select from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise exception 'Choose a valid IANA time zone.';
  end if;
  insert into public.households(name, time_zone, event_color)
    values (trim(p_name), p_time_zone, p_event_color) returning id into household_id;
  return household_id;
end;
$$;

create function public.save_household_details(p_household_id uuid, p_name text, p_time_zone text, p_event_color text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise exception 'Choose a valid IANA time zone.';
  end if;
  update public.households set name = trim(p_name), time_zone = p_time_zone, event_color = p_event_color
    where id = p_household_id;
  if not found then raise exception 'Household could not be found.'; end if;
end;
$$;

create function public.save_household_members(p_household_id uuid, p_members jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.households where id = p_household_id for update;
  if not found then raise exception 'Household could not be found.'; end if;
  if exists (
    select from jsonb_to_recordset(p_members) as input(id uuid)
    join public.household_members m on m.id = input.id
    where m.household_id <> p_household_id
  ) then
    raise exception 'A member belongs to a different household.';
  end if;

  insert into public.household_members (
    id, household_id, display_name, member_type, display_color, show_on_dashboard, allow_profile_switch,
    enable_availability, enable_checkins, enable_emotions, enable_stickers, enable_rocking_chair,
    rocking_chair_minutes, active, sort_order
  )
  select id, p_household_id, trim(display_name), member_type, display_color, show_on_dashboard, allow_profile_switch,
    enable_availability, enable_checkins, enable_emotions, enable_stickers, enable_rocking_chair,
    rocking_chair_minutes, active, sort_order
  from jsonb_to_recordset(p_members) as m (
    id uuid, display_name text, member_type text, display_color text, show_on_dashboard boolean,
    allow_profile_switch boolean, enable_availability boolean, enable_checkins boolean, enable_emotions boolean,
    enable_stickers boolean, enable_rocking_chair boolean, rocking_chair_minutes smallint, active boolean, sort_order integer
  )
  on conflict (household_id, id) do update set
    display_name = excluded.display_name,
    member_type = excluded.member_type,
    display_color = excluded.display_color,
    show_on_dashboard = excluded.show_on_dashboard,
    allow_profile_switch = excluded.allow_profile_switch,
    enable_availability = excluded.enable_availability,
    enable_checkins = excluded.enable_checkins,
    enable_emotions = excluded.enable_emotions,
    enable_stickers = excluded.enable_stickers,
    enable_rocking_chair = excluded.enable_rocking_chair,
    rocking_chair_minutes = excluded.rocking_chair_minutes,
    active = excluded.active,
    sort_order = excluded.sort_order;
end;
$$;

create function public.advance_household_setup(p_household_id uuid, p_step smallint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.households set setup_step = greatest(setup_step, p_step)
    where id = p_household_id and p_step between 1 and 4;
  if not found then raise exception 'Invalid household setup step.'; end if;
end;
$$;

create function public.save_device(
  p_id uuid, p_household_id uuid, p_name text, p_behavior text,
  p_default_member_id uuid default null, p_active_member_id uuid default null
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select profile_id from unnest(array[p_default_member_id, p_active_member_id]) as profiles(profile_id)
    where profile_id is not null and not exists (
      select from public.household_members m
      where m.id = profile_id and m.household_id = p_household_id and m.active and m.allow_profile_switch
    )
  ) then
    raise exception 'Choose an active, switchable profile in this household.';
  end if;
  insert into public.devices(id, household_id, name, default_member_id, active_member_id, profile_behavior)
    values (p_id, p_household_id, trim(p_name), p_default_member_id, p_active_member_id, p_behavior)
    on conflict (id) do update set name = excluded.name, default_member_id = excluded.default_member_id,
      active_member_id = excluded.active_member_id, profile_behavior = excluded.profile_behavior
    where public.devices.household_id = excluded.household_id;
  if not found then raise exception 'Device belongs to a different household.'; end if;
end;
$$;

-- Phase 2 grants are for the loopback-only developer install.
grant select on public.households, public.household_members, public.devices to anon;
revoke execute on function public.initialize_household(text, text, text),
  public.save_household_details(uuid, text, text, text), public.save_household_members(uuid, jsonb),
  public.advance_household_setup(uuid, smallint), public.save_device(uuid, uuid, text, text, uuid, uuid) from public;
grant execute on function public.initialize_household(text, text, text),
  public.save_household_details(uuid, text, text, text), public.save_household_members(uuid, jsonb),
  public.advance_household_setup(uuid, smallint), public.save_device(uuid, uuid, text, text, uuid, uuid) to anon;
