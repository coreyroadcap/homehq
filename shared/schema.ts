// Row shapes returned by the HomeHQ API. Shared by the browser app and the Worker.

export interface Household {
  id: string
  name: string
  time_zone: string
  event_color: string
  setup_step: number
  created_at: string
  location_name: string | null
  latitude: number | null
  longitude: number | null
}

export interface Member {
  id: string
  household_id: string
  display_name: string
  member_type: string
  display_color: string
  show_on_dashboard: boolean
  allow_profile_switch: boolean
  return_home_when_idle: boolean
  /** Phone bottom tabs as comma-separated page keys (shared/nav.ts); null uses the default. */
  tab_bar: string | null
  enable_availability: boolean
  enable_checkins: boolean
  enable_emotions: boolean
  enable_stickers: boolean
  enable_rocking_chair: boolean
  rocking_chair_minutes: number | null
  active: boolean
  sort_order: number
}

export interface Device {
  id: string
  household_id: string
  name: string
  default_member_id: string | null
  active_member_id: string | null
  profile_behavior: string
}

export interface CalendarEventRow {
  id: string
  household_id: string
  title: string
  description: string | null
  location: string | null
  all_day: boolean
  start_wall: string
  end_wall: string
  start_at: string | null
  end_at: string | null
  start_date: string
  end_date: string
  time_zone: string
  color: string | null
  recurrence_rule: string | null
  recurrence_stop: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export type CalendarEvent = CalendarEventRow & {
  members: { member_id: string }[]
  reminder: { offset_minutes: number } | null
  exceptions: { original_start: string; override_event_id: string | null }[]
}

export type Scope = 'series' | 'occurrence' | 'future'

export interface EventInput {
  title: string
  description?: string | null
  location?: string | null
  all_day: boolean
  start_wall: string
  end_wall: string
  time_zone: string
  color?: string | null
  recurrence_rule?: string | null
  /** Inclusive last day (YYYY-MM-DD) of a repeating event; null = forever; omitted = keep the current end. */
  recurrence_until?: string | null
  member_ids?: string[]
  reminder_minutes?: number | null
}

export type MemberDraft = Omit<Member, 'household_id'>
