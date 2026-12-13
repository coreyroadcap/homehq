# HomeHQ — Implementation plan
Version 2.0 | 2026-12-12 | Phases 1–2 done and live

Version 2.0 replaces the original seven-phase plan (1.0, 2026-12-02). Scope comes from the feature questionnaire both adults answered on 2026-12-12 (`/questionnaire`). Where their answers differed, the owner's answer was used. The scope decisions are listed in docs/REQUIREMENTS.md under "Scope decisions (2026-12-12)" and override the older requirement text.

Build vertical slices, not all tables up front. Each phase includes D1 migrations, tests, phone-first responsive UI and documentation updates. Use synthetic fixtures before real household data. No delivery dates estimated.

## Stack as built
Cloudflare Worker serving the app and an `/api` JSON API, Cloudflare D1 (SQLite) for data, Cloudflare Access (one-time PIN, two adults' emails) for sign-in, and GitHub Actions deploying every push to `main` (migrations, then the Worker). Supabase, PostgreSQL and Docker were dropped on 2026-12-11. Weeks run Sunday to Saturday.

## Done
1. **Foundation**: repository, frontend stack, migrations, lint/typecheck/test scripts, app shell, time-zone helpers, error handling.
2. **Household and calendar**: resumable setup wizard, member capabilities, profile switching, device settings, dashboard, monthly/weekly calendar, recurrence with DST handling, optional event reminders.
- **Outside the original phases**: move to Cloudflare with Access sign-in (the sign-in part of the old Phase 7), live Open-Meteo weather with a 7-day page, phone layout with a bottom tab bar, and the feature questionnaire.
- **House projects tracker** (2026-12-12, requested by the owner, outside the numbered phases): `/projects` lists bigger one-off jobs on the house (remodels, repairs, upgrades) shared by both adults, with priority (Must do / Optional / Pie in the sky), status (Not started / Scheduled / In progress / On hold / Done), a target date or season, notes, and "do this after" ordering between projects (loops refused; unfinished prerequisites shown as "Waiting on"). Views: by priority and a season timeline. Seeded with the owners' starter list. It belongs with Phase 4's house area but is separate from routine maintenance: no assets, schedules or service history. No cost tracking (money is out).

## 2a. Quick changes from the questionnaire (small, do first) (done 2026-12-12 except the recycling suggestion)
- Remove the automatic day/night theme (neither adult wants it). Keep manual System / Light / Dark; existing "automatic" preferences fall back to System.
- Make "return home after five minutes idle" a per-profile setting instead of always on (owner note).
- Suggest a recurring all-day calendar event for recycling week (every 2 weeks), which covers the one chore the owner wants tracked without a chores module.
Acceptance: theme no longer switches by clock; idle return follows the active profile's setting, off for profiles that turn it off; existing data is preserved.

## 3. Tasks and weekly planning (built 2026-12-12, in review)
- Quick capture, backlog, optional single owner (either adult can complete), weekly commitments with an optional day, manual subtasks, an explicit decision for unfinished commitments (no automatic carry-forward), edit and undo.
- Planning is **weekly first**. A simple day view lets you pick tasks for a day and drag them into order. **No time estimates, no actual-duration prompt, no total-time display, no suggestions or conflict warnings.**
- Subtasks complete separately from their parent; a parent is not auto-completed and work is not double-counted.
- Later (not in this phase): reusable task templates.
Acceptance: either adult completes shared work; completion records who and when; unfinished commitments need a decision and keep their history; rescheduling keeps history; subtasks and parents counted once. Decide the weekly planned/unplanned cutoff first (see open decisions).

## 4. House, vehicles and maintenance
Part 1 built 2026-12-13: routines (groups of recurring items, e.g. one line per bathroom), date intervals counted from completion or fixed, service history with optional who/notes, undo, spreading a routine's due dates, and due items on Home and the Tasks week view (shown in place instead of creating backlog tasks, so weekly cleaning doesn't flood the backlog). Cleaning routines were added at the other adult's request, though recurring chores were on the Later list. Part 2 built 2026-12-13: assets with meters, readings and usage logs, usage intervals combined with dates (whichever first), parts with readiness that resets after service. Part 3 built 2026-12-13: seasonal schedules (chosen months each year). Remaining: photos (need file storage, e.g. R2: ask before adding).
- Assets (house systems, vehicles, equipment) with optional category, location, model, serial, photos and specs; service schedules by date, usage or season with combined thresholds (whichever first); meter readings and usage logs (including mower/blower hours without a meter); baseline setup for unknown history; heads-up when service approaches and one backlog task when due; parts per job with On hand / Need to buy / Not sure; service history.
- Service history: date and notes required; who did it and photos optional (the other adult doesn't need them).
Acceptance: combined thresholds trigger on the earliest condition; unknown baseline generates no due task; repeated evaluation creates no duplicates; completion is atomic; readiness resets to Not sure after service; fixed and actual-based cadence tested; edits and reversals keep later records consistent. Verify part specifications manually.

## 5. Displays, alerts and reliability
- Kitchen and office displays that stay signed in safely (Access service tokens or a device enrollment flow), live updates across phones and displays (replacing the one-minute refetch), phone notifications (event reminders you set, the weekly meeting reminder, important overdue maintenance; ordinary tasks never notify), scheduled jobs for due-service checks, and automated D1 backups with a tested restore.
- Later (not in this phase): offline viewing.
Acceptance: unauthorized access denied; a change on one device appears on the others within seconds; iPhone and display notification behavior verified; restore from backup tested; Cloudflare costs reviewed.

## 6. Kids' feelings
- Children pick a feeling emoji on their dashboard card; it clears overnight in the household time zone. Current status only, no history or analytics.
- Later (not in this phase): stickers for kids and the "Ya aight?" check-ins between adults.
Acceptance: emoji resets overnight; no child availability; hidden members (the newborn) get no card.

## 7. Weekly meeting
- Guided five-minute review: last week's planned vs unplanned work and commitments kept (counts, not time), upcoming events, maintenance coming due, and confirming next week's commitments. Lower priority because the household already runs this meeting in another app.
Acceptance: normal meeting under five minutes; empty sections skipped; confirming next week does not overwrite the current week; the Sunday week transition is correct; adherence is reported separately from planned/unplanned composition.

## Later list (wanted as "maybe", not scheduled)
Task templates, offline viewing, stickers, check-ins, a shared shopping list, meal planning (the other adult offered to share their list and meal plans), household notes, and recurring chores beyond recycling.

## Out
Automatic day/night theme, time estimates and actual-duration tracking, task suggestions, adult status/availability cards, the Rocking Chair timer, external calendar sync, and bills/money. Also still excluded from the original plan: messaging, full inventory, OCR, homeschool module and automated daily planning.

## Open implementation decisions
- Weekly planned/unplanned cutoff: default chosen in Phase 3 is "committed by the end of the week's Sunday" (see docs/PROGRESS.md); change it if the weekly meeting lands elsewhere.
- When the weekly meeting happens given a Sunday–Saturday week (Saturday evening for the coming week, or Sunday for the week just started).
- Exact DDL, indexes and constraints for each phase; meter reconciliation and historical correction edge cases.
- Display sign-in method, notification delivery on iPhone (web push needs the app installed to the home screen), live-update mechanism (Durable Objects or polling), backup schedule and retention.

## Definition of done
Feature meets agreed requirements and acceptance criteria, tests pass, migrations apply cleanly to D1, failure states handled, phone and display layouts checked, documentation updated. Any scope change must be explicitly reviewed; do not silently add items from the Later or Out lists.
