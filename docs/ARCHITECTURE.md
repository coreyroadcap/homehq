# HomeHQ — Architecture baseline
Version 1.0 | 2026-12-02

## Approved stack
> **Changed 2026-12-11 (owner decision):** hosting and data moved to Cloudflare. The Worker serves the app and an `/api` JSON API backed by Cloudflare D1 (SQLite); Cloudflare Access limits the site to the household's adults and the Worker verifies the Access token on every API call. Supabase, PostgreSQL and Docker are no longer used. Where this document says PostgreSQL, JSONB, timestamptz, RLS, Supabase Storage or Realtime, read: D1 tables with checks and foreign keys, JSON text, ISO-8601 UTC text, Access plus Worker checks, Cloudflare R2 (when attachments arrive), and periodic refetching. Operations listed below run as Worker functions that write in one atomic D1 batch.

React, TypeScript, Vite, Tailwind CSS, shadcn/ui, React Router, TanStack Query, IndexedDB, PostgreSQL, Supabase API/Storage/Realtime/Auth, Docker, Vitest, Playwright, private GitHub repository, eventual Cloudflare Pages hosting. Responsive PWA. Local Supabase first, private access only; secure cloud deployment later. No service-role key in browser. Cloud free tier is a target, not a verified guarantee.

## Design principles
UUID identifiers, snake_case, timestamptz for instants, household-local dates for planning/all-day events, IANA time zones, JSONB only for flexible specifications. Household ownership from day one; actor separate from task owner and future authentication identity. Versioned SQL migrations. Relational constraints and database functions enforce critical rules; application services orchestrate queries, validation and presentation.

## Logical schema (37 proposed tables)
Columns below are logical, not executable DDL. Unless otherwise indicated each table has UUID id; ownership is direct or inherited through constrained relationships. Add timestamps and indexes as appropriate.

### Household
- households: name, time_zone, settings, setup_progress.
- household_members: household_id, display_name, member_type, display_color, show_on_dashboard, allow_profile_switch, enable_availability/checkins/emotions/stickers/rocking_chair, rocking_chair_minutes, active, sort_order, availability_status/updated_at/expires_at, current_emotion, emotion_updated_at.
- devices: household_id, name, default_member_id, profile_behavior, settings.

### Calendar
- calendar_events: household_id, title, description, location, start_at, end_at, all_day, start_date, end_date, time_zone, color, recurrence_rule, recurrence_detail (extra RRULE parts such as INTERVAL=2;WKST=SU), recurrence_stop, created_by, created_at, updated_at.
- calendar_event_members: event_id, member_id.
- calendar_event_exceptions: event_id, original occurrence identity, cancellation/override values.
- calendar_event_reminders: event_id, reminder offset/configuration.
Use RRULE; expand bounded windows rather than materialize all future events. Future edits split series. Define exclusive all-day end dates and stable occurrence identity during implementation. No member association means general household event (proposed).

### Tasks and planning
- tasks: household_id, parent_task_id, assigned_member_id, asset_id, maintenance_occurrence_id, title, description, status, priority, estimated_minutes, due_date, created_by, created_at, updated_at.
- weekly_plans: household_id, week_start_date, confirmed_at, confirmed_by, created_at.
- task_plan_entries: task_id, weekly_plan_id, planned_date (nullable), estimated_minutes snapshot, sort_order, status, planned_by, planned_at, resolved_at.
- task_completions: task_id, plan_entry_id, completed_by, completed_at, estimated_minutes, actual_minutes, daily_planned, weekly_planned, notes, recorded_at.
- task_templates: household_id, title, description, estimated_minutes.
- task_template_items: template_id, parent_item_id, title, estimated_minutes, sort_order.
- weekly_meetings: household_id, weekly_plan_id, completed_at, completed_by.
Task lifecycle Open/Completed/Canceled; planning lifecycle separate. Preserve rescheduling history. Finalize independent weekly/daily membership semantics and cutoff before implementation.

### Assets
- assets: household_id, category_id, location_id, parent_asset_id, name, manufacturer, model_number, serial_number, manufactured_on, acquired_on, specifications JSONB, notes, active.
- asset_categories: household_id, name.
- asset_locations: household_id, name.
- asset_meters: asset_id, name, unit, tracking_method, initial_value, initial_value_date, active.
- asset_usage_logs: asset_meter_id, task_completion_id, entry_type, value, usage_date, recorded_by, used_by, notes, created_at.
Support multiple meters, incremental logs and absolute readings. Define reconciliation rules before mixing entry types; do not double count. Historical corrections must recalculate safely.

### Maintenance
- maintenance_schedules: asset_id, title, instructions, estimated_minutes, reset_method, priority, assigned_member_id, active, created_at, updated_at.
- maintenance_intervals: maintenance_schedule_id, asset_meter_id, interval_unit, interval_value, advance_notice_value, seasonal/calendar anchor, active.
- maintenance_occurrences: maintenance_schedule_id, status, created_at, completed_at.
- maintenance_occurrence_thresholds: maintenance_occurrence_id, maintenance_interval_id, baseline_date, baseline_meter_value, due_date, due_meter_value.
- maintenance_service_logs: maintenance_schedule_id, maintenance_occurrence_id, task_completion_id, record_type, serviced_on, performed_by, notes, recorded_at.
- maintenance_service_meter_values: service_log_id, asset_meter_id, value.
- maintenance_supplies: maintenance_schedule_id, name, part_number, specifications, reference information.
- maintenance_supply_readiness: occurrence_id, supply_id, readiness, updated_at.
Service/Historical/Baseline record types proposed; baseline is not a service. Unknown baseline prevents automatic due generation. Actual/fixed reset and combined thresholds require explicit edge-case tests.

### Family
- member_checkins: household_id, requested_by, requested_from, requested_at, response, responded_at, acknowledged_at, expires_at.
- stickers: name, design reference.
- member_stickers: member_id, sticker_id, awarded_by, awarded_at.
- rocking_chair_sessions: household_id, member_id, recorded_by, started_at, ended_at, target_duration_seconds, actual_duration_seconds, timer_enabled, status, reason, notes, created_at.
Timer remaining derived from timestamps; expiry does not close session. Current availability/emotion stored on member, not history. Proposed purge of acknowledged/expired check-ins.

### Shared infrastructure
- attachments: household_id, storage_path, original_filename, mime_type, file_size_bytes, title, description, uploaded_by, created_at, explicit nullable parent FKs with exactly-one constraint.
- reference_links: household_id, URL, label, explicit parent relationship.
- notifications: household_id, type, payload/reference, scheduled_at, created_at.
- notification_recipients: notification_id, member_id, read_at, delivery state.
- asset_templates: name, category, suggested specifications.
- maintenance_templates: asset_template_id, suggested service and intervals.
Attachment parent types include asset, schedule, supply, service log, task, completion and member. Object storage is not transactional with PostgreSQL; use staged upload/cleanup and retryable deletion.

## Integrity and operations
Enforce same-household references, one weekly plan per week, one open maintenance occurrence per schedule, one task per occurrence, one active daily entry and effective completion per task, valid units/dates, one active timeout per child and one pending check-in per pair. Expired check-ins must be resolved before new requests. Use unique indexes, checks, FKs and transactions; prevent duplicate processing under concurrency.
Operations: complete_task, reschedule_task, record_asset_usage, complete_maintenance, evaluate_maintenance, confirm_weekly_plan, request_checkin, respond_to_checkin, end_rocking_chair, initialize_household, undo_completion. Maintenance completion atomically records service, closes occurrence, completes associated task, creates next thresholds and resets readiness. Undo must respect later dependent services. Edit/undo, not full audit trail.

## Runtime and deployment
Local Docker/Supabase with migrations and seed fixtures; no unauthenticated public exposure. React features organized by dashboard, calendar, tasks, planning, assets, maintenance, family, parenting, weekly-meeting, notifications, onboarding, settings; shared app/components/hooks/lib/types. Supabase migrations/functions/tests; tests and docs at root.
App updates: public/_headers serves pages with `no-cache` and hashed /assets files as immutable. Each build writes dist/version.json; the app checks it on return to the foreground, on reconnect and every 5 minutes, reloads itself when nobody is editing (no open dialog, focused field or unsaved form, 30 s idle), and otherwise shows an "Update available" button. The home screen app also supports pull-to-refresh.

Local catch-up processing on startup/active use; hosted scheduled jobs for due maintenance, expiration, rollover and reminders. Jobs idempotent. Realtime invalidates/refetches queries; database authoritative. IndexedDB read cache scoped to household and authorized device; clear on logout/revocation when reachable. No offline mutation queue. Offline cache revocation cannot be guaranteed while disconnected; minimize sensitive cached content.
Before shared deployment: authentication identity mapping, household RLS, private storage policies, secure device access, backup/restore, migration of data and objects, HTTPS, notification permission testing and cost verification. Auth-specific tables may expand the logical inventory.
