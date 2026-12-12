# HomeHQ — Requirements baseline
Version 1.1 | 2026-12-12 | Planning baseline with scope decisions

## Scope decisions (2026-12-12)
Both adults answered the feature questionnaire; the owner's answer was used where they differed. These override the sections below.
- **Remove:** automatic day/night theme (keep manual System / Light / Dark); time estimates, total duration and actual-duration prompts; task suggestions and conflict flags; adult availability/status cards; the Rocking Chair timer.
- **Change:** five-minute idle return becomes a per-profile option. Planning is weekly first; a day view only picks and orders tasks. Daily planned classification is dropped; only weekly planned/unplanned is tracked. Service history keeps who and photos optional.
- **Later (maybe):** task templates, offline viewing, stickers, "Ya aight?" check-ins, shared shopping list, meal planning, household notes, recurring chores (recycling every other week is handled with a recurring calendar event for now).
- **Still excluded:** external calendar sync, finances/bills, plus the exclusions listed at the end.
- **Kept as planned:** calendar, recurring events, weather, profiles, quick capture, backlog, owner, weekly commitments, subtasks (complete separately), unfinished decisions, edit/undo, all maintenance features, kids' feelings, the weekly meeting, displays, notifications, live updates and backups.

## Purpose
Reduce missed family events and repeated conversations, improve execution of planned work, and make property maintenance easier to remember, prepare for and record. HomeHQ supports the household rather than dictating its behavior. Retrospective entry must be possible.

## Household and setup
- Two adults, three children; newborn is a household member without an active dashboard profile initially.
- Progressive, resumable setup wizard: household/time zone, members and capabilities, property systems, vehicles/equipment, suggested maintenance review, family schedule, review. Skipping and resuming must not duplicate records.
- Initial property: owned single-family home, HVAC/heat pump, water heater, garage, private well, septic, water softener, detached building, fireplace, water filtration. Review overlapping systems before seeding. Three vehicles; riding/zero-turn mower, push mower, leaf blower, ATV/UTV.
- Separate switchable profiles, shared information and functionality; sign-in through Cloudflare Access for the two adults (live since 2026-12-11). Per-device active profile preference, including remembering last profile or returning to default on inactivity. Authentication required before remote family deployment.

## Dashboard and calendar
- Same functionality on kitchen display, office display and phones; responsive layouts. Show active profile, clock, hourly temperature and rain forecast, today/tomorrow events, permanent Sunday–Saturday weekly calendar with current day highlighted, full daily task plan, family cards and important reminders/overdue work.
- Manual theme (Match this device / Light / Dark). Return home after five minutes idle, chosen per profile (on by default).
- Traditional monthly calendar with event text/details in day cells rather than dots alone. Tap empty day to add and event to edit. Calendar contains events only, not maintenance or tasks.
- Events support title, dates/times, all-day, optional member associations, manually selected colors with household default. Proposed optional location, notes and recurrence. No default event reminders; optional per-event reminders.
- Recurring event editing: individual occurrence, future occurrences, entire series (proposed behavior). Preserve local wall time across daylight saving changes.

## Tasks and assisted planning
- Quick capture, backlog, daily plans and flexible weekly commitments with optional assigned day. Optional single owner; either adult may complete; all tasks visible to both.
- Quickly reorder daily tasks and edit estimates. Show total estimated duration; no capacity tracking. Recommend work and flag conflicts; user decides, no automatic daily plan.
- Manual subtasks and reusable templates; no AI breakdown initially. Avoid double-counting parent and child work.
- Completion asks actual duration, prefilled with estimate; preserve both, completion actor/date. No mandatory timer.
- Unfinished daily work requires explicit planning decision; no automatic carry-forward. Preserve planning history.
- Track daily and weekly planned classifications independently. Proposed daily cutoff: before local day starts. Weekly classification cutoff remains to be finalized. Report planned/unplanned completed work separately from commitment adherence.
- Edit and undo historical records; recalculate dependent statistics and states.

## Assets and maintenance
- Unified assets for property systems, vehicles and equipment. Optional category and physical location. Record model, serial, photos, specifications and references progressively; no mandatory OCR.
- Maintenance definitions support calendar, usage, seasonal and manual triggers, combined thresholds (whichever first). Reset from actual service by default; fixed cadence configurable.
- Unknown history: recommend establishing baseline; do not assume prior service or generate due work until baseline established. Prior service, current service or manual baseline supported.
- Track meter readings and incremental equipment usage (e.g. mower/leaf blower hours without physical meter), standalone or optionally linked to task completion. Historical entries and starting balances supported.
- Approaching service suggests preparation; due service creates one backlog task; overdue work visible. No automatic daily assignment.
- Task-specific supplies only: exact parts/specs/photos/links and readiness On hand / Need to buy / Not sure. Reset readiness to Not sure after service. No quantity inventory, consolidated purchase list or cost tracking. Missing supplies do not block completion.
- Service history includes date, actor, relevant readings and optional notes/photos. Unscheduled service may optionally count in task statistics. Correct or undo records consistently; resolve dependent later services before unsafe reversal.
- Attachments independent per parent; no reuse or document library. Verify suggested maintenance specifications against manufacturer before treating as authoritative.

## Family coordination
- Adult availability manually set, optional expiration. No child availability reporting. Current status only; no historical emotional analytics.
- Tap adult card to request “Ya aight?” check-in; recipient responds from card. Proposed response scale: All good / Hanging in there / Could use a break / Need some backup / Gonna lose it. No messaging platform. Proposed one pending request per pair, expiration and acknowledgement.
- Children can choose feeling emoji; reset overnight. Stickers are playful participation, not behavior scores or formal rewards.
- Rocking Chair supports optional live timer and retrospective record. At zero alert and show Ready to end timeout; parent confirms end. No overtime display. Retrospective duration/reason optional.

## Weekly meeting
- Sunday evening, maximum five minutes, guided by application. Week Sunday–Saturday (changed from Monday–Sunday by owner, 2026-12-11); plan next week without replacing current week prematurely.
- Review prior planned/unplanned work, upcoming events, maintenance readiness and priorities; skip empty sections, focus on decisions and confirm weekly commitments. Detailed agenda timing is provisional.

## Notifications and offline
- Selective alerts: optional event reminders, check-ins/responses, timer completion, meeting reminder and important overdue indicators. Ordinary tasks remain dashboard-visible. Exact sound/device policies pending.
- Offline viewing of previously cached household information, with stale timestamp and offline indicator. No offline edits; reconnect refreshes data. Weather cache labeled stale. Do not promise background alerts while offline.

## Explicit exclusions
Initial authentication, private lists, messaging, full inventory, shopping/purchase lists, finances, routine chore tracking (including trash), household notes, OCR, homeschool module, automated daily planning and external calendar synchronization. Authentication is deferred only until secure shared deployment.
