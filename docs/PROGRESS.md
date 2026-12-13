# HomeHQ implementation progress

## Current implementation phase

Phases 1–2 are done and live at homehq.coreyroadcap.workers.dev. The plan was rewritten on 2026-12-12 from the feature questionnaire (docs/IMPLEMENTATION.md v2.0). 2a quick changes are done except the recycling suggestion. Phase 3 Tasks and weekly planning is built (awaiting review); next is Phase 4 Maintenance.

## Completed work

- 2026-12-13: The calendar shows the 11 US federal holidays (New Year's Day, Martin Luther King Jr. Day, Presidents' Day, Memorial Day, Juneteenth, Independence Day, Labor Day, Columbus Day, Veterans Day, Thanksgiving, Christmas Day). They are computed from their rules in `shared/holidays.ts`, so every year has them and nothing is stored in D1. A fixed-date holiday on a Saturday also shows "(observed)" on the Friday before, and on a Sunday on the Monday after (New Year's Day on a Saturday is observed Dec 31). Holidays appear as read-only all-day entries with a flag and dashed border on the month grid, phone list, phone month grid (★ marker), and the home screen; they cannot be opened, edited or deleted.
- 2026-12-13: Organized Settings into groups, shown as an iOS-style list where each row opens its own page (`/settings/<section>`): the active profile (bottom tabs and return home when idle, which moved here from Members and saves right away through `save_member_idle`), Household (name and time zone, members, weather location), This device (theme, device name, default profile and idle behavior), Account (signed-in email from the new `GET /api/me`, Sign out) and About (questionnaire, build version). Theme and Sign out still show before setup is finished.
- 2026-12-12: Phase 3 Tasks and weekly planning. New Tasks tab (`/tasks`, also in the phone tab bar) with Week and Backlog views and a "Today's tasks" card on the dashboard. Quick capture adds to the backlog, the week being viewed, or a day. Tasks have an optional adult owner, notes and steps (subtasks) that are checked off separately from the task. Each week has an "Any day" list and Sunday–Saturday lists; "Plan day" opens a day view to pick tasks from the week, other days or the backlog and drag them into order (touch, mouse or arrow keys). Completion records who and when. Drop keeps a task and its history (bring it back from the backlog); Delete removes it. Complete, drop, move and pick actions offer Undo. Unfinished tasks from an ended week never move on their own: the current week shows "Unfinished from earlier weeks" with This week / Backlog / Drop for each (and all at once). Schema in `migrations/0006_tasks.sql` (`tasks`, `task_commitments`), logic in `worker/tasks.ts`, tests in `worker/tasks.test.ts`.
- 2026-12-12: 2a quick changes. Removed the automatic day/night theme; Settings offers Match this device / Light / Dark, and a saved "automatic" choice now means Match this device. Returning home after five minutes idle is now a per-member checkbox under Members ("Return home after five minutes idle", on by default, `migrations/0005_member_idle_return.sql`); when the active profile has it off, idle does nothing, and the device's "Profile after five minutes idle" choice only applies to profiles that return home.
- 2026-12-12: Both adults answered the feature questionnaire. The implementation plan and requirements were updated from the answers (owner's answer used on the two differences: service history and meter logs stay in).
- 2026-12-12: Added the feature questionnaire at `/questionnaire` (PR 5).
- 2026-12-12: Reworked the phone layout. Phones get a bottom tab bar (Home, Calendar, Weather, Settings) and a slim sticky top bar with the profile picker; wider screens keep the links in the header. Theme and Sign out moved to a "Display and sign-in" panel in Settings. The page respects iPhone safe areas (`viewport-fit=cover`). On phones the calendar is a day-by-day list for the month that starts at today (earlier days on request) instead of the seven-column grid, and the dashboard's This week list hides empty days other than today. The Phase 2 Chromium scenario passed again against a local D1 database.
- 2026-12-12: Replaced the sample weather with a live Open-Meteo forecast (free, no API key). The home location is chosen once in Settings by town or ZIP code and stored rounded to about 1 km (`migrations/0002_weather.sql`). The Worker (`worker/weather.ts`) fetches at most once per 30 minutes per household and keeps the last forecast in D1, showing it marked out of date if the provider is down. The dashboard leads with today's weather (current conditions, high/low, rain chance, wind, the next 24 hours as four 6-hour blocks with temperature, feels-like and rain chance for deciding what to wear, and the next three days); the new Weather page adds a 24-hour strip and a detailed card for each of the next seven days (morning/afternoon/evening, precipitation amounts, feels-like, wind and gusts, UV, sunrise and sunset).
- 2026-12-11: Moved from Supabase to Cloudflare at the owner's request. The app is served by a Cloudflare Worker with a D1 database (`migrations/0001_household_calendar.sql`) and a JSON API in `worker/`. Cloudflare Access protects the site and the Worker re-verifies the Access token (fails closed if unconfigured). The PostgreSQL functions were ported to `worker/store.ts`, with each write applied as one atomic D1 batch. The pgTAP checks were ported to `worker/store.test.ts`, which runs the real migration on in-memory SQLite. Weeks now start on Sunday.

- Phase 1 is recorded in local commit `1838bd1` (built on Supabase, later replaced by D1).
- Added a resumable household wizard, member capabilities, profile switching, and per-browser device preferences. A member can be hidden from the dashboard and profile switcher while remaining available for calendar associations.
- Added a monthly calendar and Sunday–Saturday dashboard calendar with event text, today and tomorrow views, and a household-local clock. Event creation supports timed and all-day ranges, optional members, location and notes, colors, and opt-in reminder offsets.
- Added daily, weekly, monthly-by-date, and yearly recurrence. Event editing and deletion can target one occurrence, future occurrences, or the whole series.
- (2026-12-12) Event form rebuilt phone-first in Outlook order (title + color, people, all day, start | end side by side, duration, repeat, reminder, location, description). Moving the start keeps the length. Repeat now supports every N days/weeks/months/years, chosen weekdays, monthly on a date or the nth/last weekday, and forever or until a date. Extra rule parts are stored in `calendar_events.recurrence_detail` (migration 0007); plain FREQ rules are unchanged.
- Added family cards, automatic day/night theme, five-minute idle return, and an hourly weather card backed by a labeled sample adapter.
- Added database migrations and rollback-only pgTAP fixtures, calendar unit tests, and a browser scenario backed by a disposable local database (Supabase at the time; now `wrangler dev` with local D1). Updated local startup and manual testing steps in the README.

## Outstanding work

- See docs/IMPLEMENTATION.md for the remaining phases. Property and equipment setup belongs with Phase 4. Background reminder delivery and backups belong with Phase 5; offline reads moved to the Later list. Sign-in is done.

## Technical decisions

- Weekly planned/unplanned cutoff (open decision, default chosen 2026-12-12): a task counts as planned for a week if it was committed by the end of that week's Sunday, household time, so planning on Saturday evening or Sunday both count. Anything added Monday onward is "added during the week". The week header reports planned and added work separately; a planned task that leaves the week unfinished still counts in the planned total. Subtasks are never counted.
- Each week a task is committed to gets a `task_commitments` row that is kept when the task moves on (outcome done / moved / backlog / dropped, with who and when). Moving a task back to a week reuses that week's row. Undoing a move made within the last hour removes the row that move created, so undo leaves no stray history.
- (Superseded by D1: each write is one atomic D1 batch in `worker/store.ts`.) Originally used Supabase transactions for setup creation, member upserts, device saves, event writes, recurrence splits, and linked member and reminder updates. Browser requests use only the local publishable key. Phase 2 grants are for the loopback-only development install.
- Store timed events as instants alongside their wall-clock anchors and IANA time zone. Store all-day ranges with exclusive end dates. Generate RRULE occurrences inside the visible date range, then convert timed occurrences to instants.
- For a spring clock gap, move the occurrence forward by the gap. Use the later instant for repeated autumn wall times, matching the original PostgreSQL behavior. Keep separately edited occurrences as standalone events if a series timing change invalidates their original anchors.
- Theme is manual: Match this device, Light or Dark (the automatic day/night theme was removed in 2a). Five minutes of inactivity returns home and applies the device's profile preference, but only when the active profile has "Return home after five minutes idle" on.
- Reminder offsets are opt-in and appear on the open dashboard when due. The app rejects offline mutations instead of queuing them.

## Deviations from approved documentation

- Per Phase 2 approval, property, vehicles, equipment, and maintenance review are deferred to the corresponding later modules.

- Feature questionnaire (2026-12-12, requested by the owner): `/questionnaire` lets each adult mark planned features Want it / Maybe / Don't need with notes, saved per Access email in `feature_votes`, and compares both sets of answers. It is a planning aid, not a household feature; question ids live in `shared/questionnaire.ts`.

- House projects tracker (2026-12-12, requested by the owner): `/projects` with `house_projects` and `house_project_dependencies` (migration 0004, which also seeds the owners' starter list into the existing household). Separate from Phase 4 maintenance; no costs.

- Calendar-first phone home (2026-12-12, requested by the owners): on phones the home screen lists the coming week's events (today first, finished events dimmed), then today's tasks; the weather card, week grid and family card stay on larger screens only. The phone header shows the current temperature and today's high/low, and tapping it opens a short forecast (now, four 6-hour blocks, next three days) with links to the hourly and 7-day sections of `/weather`. The phone calendar defaults to a compact month grid with event dots and the picked day's events below; the existing day list is one tap away and the choice is remembered per device.

## Verification and test results

- (Supabase era, before 2026-12-11) Both Phase 2 migrations applied to the local HomeHQ database. All migrations replayed on a separate disposable database with its API, PostgreSQL, and Studio bound to loopback.
- Lint, strict type checking, Vitest, and the production build passed. The 28 Vitest cases include daylight saving transitions, all-day ranges, recurrence exceptions, and calendar boundaries.
- All 27 rollback-only PostgreSQL checks passed, covering household idempotency, hidden-member associations, same-household constraints, recurrence splits and cancellations, and opt-in reminders.
- Foundation browser regression in desktop and phone Chromium passed seven checks. The desktop keyboard shortcut check was skipped in the touch profile.
- The Phase 2 Chromium scenario passed against a disposable local database, covering setup resume, event editing, profile persistence and idle return, automatic theme, and phone viewport checks.

## Known issues and blockers

- Deployed at homehq.coreyroadcap.workers.dev behind Cloudflare Access (one-time PIN). GitHub Actions deploys every push to `main`. `/api/access-check` explains a refused sign-in without returning household data. The browser scenario has not been re-run since the move to Cloudflare.
- There are no live updates. Every screen refetches household data once a minute, so a change on one phone can take up to a minute to show on the display.

- Device-level reminder delivery is intentionally pending. No physical phone or display has been tested.
- Browser verification uses local Playwright binaries and temporary Ubuntu libraries. The regular browser setup command is in the README.
