# HomeHQ — Implementation plan
Version 1.0 | 2026-12-02 | No implementation started

Build vertical slices, not all tables up front. Each phase includes migrations, tests, responsive UI and documentation updates. Use synthetic fixtures before real household data. No delivery dates estimated.

## 1. Foundation
- Initialize private repository, approved frontend stack, local database (now Cloudflare D1 via Wrangler; Supabase and Docker until 2026-12-11), migrations, lint/typecheck/test scripts, application shell and shared components.
- Establish household ownership conventions, time-zone helpers, transactional service pattern and error handling.
Acceptance: clean checkout starts locally; migration reset works; tests run; no public unauthenticated access or privileged browser keys.

## 2. Household and calendar
- Progressive wizard and member capabilities, profile switching, device settings, dashboard, weather adapter, monthly/weekly calendar, recurrence and optional reminders.
Acceptance: resume setup without duplicates; newborn excluded from active cards but associable with events; same calendar on responsive layouts; recurrence survives DST; all-day events do not shift; idle return and theme work; no default reminders.

## 3. Tasks and planning
- Quick capture, backlog, optional owner, daily order/estimates, weekly commitments, manual subtasks/templates, completion dialog, unfinished decisions, assisted recommendations, edit/undo.
Acceptance: either adult completes shared work; estimates and actuals preserved; rescheduling retains history; no automatic carry-forward; independent daily/weekly classifications tested; no double-counted subtasks. Finalize weekly cutoff and rollup semantics first.

## 4. Assets and maintenance
- Assets, categories/locations, independent attachments, meter readings and usage logs, service schedules/thresholds, baseline setup, readiness and service history, generated tasks and undo.
Acceptance: combined thresholds trigger on earliest condition; unknown baseline does not generate due task; repeated evaluation creates no duplicates; completion is atomic; readiness resets; fixed/actual cadence tested; historical edits and reversals preserve consistency. Verify exact part specifications manually.

## 5. Family coordination
- Availability and expiration, check-in request/response, emotions, stickers, Rocking Chair live and retrospective flows.
Acceptance: no child availability requirement; overnight emotion reset; check-in does not become messaging; timer zero alerts without closing; parent ends session; retrospective entry needs no exact duration. Confirm response labels and expiration defaults before release.

## 6. Weekly meeting
- Guided Sunday review, event outlook, maintenance exceptions, planned/unplanned statistics and next-week commitments.
Acceptance: normal meeting completes within five minutes; empty sections skipped; next-week confirmation does not overwrite current week; Monday transition correct; adherence denominator distinct from completed-work composition.

## 7. Deployment readiness
- Authentication and identity mapping (Cloudflare Access), household access checks in the Worker and storage policies, secure device enrollment, hosted scheduled jobs, realtime, offline read cache, notifications, backup/restore and migration rehearsal.
Acceptance: unauthorized household access denied; no anonymous public data; reconnect refreshes cache; offline edits disabled; stale data labeled; iPhone and display notification behavior verified; database and object restore tested; hosting costs reviewed before launch.

## Open implementation decisions
- Exact DDL, indexes, enum/check values and relationship constraints.
- Weekly planning cutoff, parent/subtask rollup, meter reconciliation and historical correction edge cases.
- Recurrence exceptions/reminder semantics, weather provider, check-in expiration and notification sounds/device policies.
- Authentication and shared-display security, offline cache retention, background scheduler and hosting limits.
- Local computer/Docker compatibility and actual deployment cost.

## Definition of done
Feature meets agreed requirements and acceptance criteria, tests pass, migration is reproducible, failure states handled, phone and display layouts checked, documentation updated. Any scope change must be explicitly reviewed; do not silently introduce excluded modules.
