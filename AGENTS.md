# HomeHQ - Development Instructions

## Project Purpose

HomeHQ is a private household management application.
It supports the household without dictating how it operates.

## Authoritative Documentation

Read these documents before implementing changes:

- docs/REQUIREMENTS.md
- docs/ARCHITECTURE.md
- docs/IMPLEMENTATION.md

These documents define the approved requirements,
architecture, business rules, and implementation roadmap.

If requirements conflict or are ambiguous, request
clarification rather than silently making assumptions.

## Development Principles

- Follow the approved implementation phases.
- Do not implement features outside the current phase.
- Prefer simple, maintainable solutions.
- Avoid unnecessary dependencies and abstractions.
- Do not introduce paid services without approval.
- Do not change approved architecture without approval.
- Preserve existing functionality when making changes.
- Keep documentation synchronized with approved changes.

## Technology Stack

- React
- TypeScript
- Vite
- Tailwind CSS
- shadcn/ui
- React Router
- TanStack Query
- Cloudflare Workers (API and static hosting)
- Cloudflare D1 (SQLite)
- Cloudflare Access (sign-in)
- IndexedDB
- Vitest
- Playwright

## Database Standards

- Use lowercase snake_case naming.
- Use UUID primary keys.
- Maintain household ownership of applicable records.
- Use foreign keys, constraints, and appropriate indexes.
- Manage schema changes through version-controlled migrations.
- Use transactional database functions for critical operations.
- Never reset or destroy existing data without approval.
- Generate TypeScript types from the database schema.

## Application Standards

- Organize source code by functional domain.
- Use strict TypeScript.
- Avoid unnecessary use of any.
- Separate presentation from business logic.
- Build responsive, touchscreen-friendly interfaces.
- Support desktop, tablet, and mobile layouts.
- Support light and dark themes.
- Include accessible loading, empty, and error states.

## Security and Privacy

- Initial development is local only.
- Authentication is deferred until approved.
- Family profiles are not authentication identities.
- Do not expose unauthenticated services publicly.
- Never commit credentials or actual household data.
- Use synthetic data for automated tests.
- Do not use production data in development fixtures.

## Testing

- Test critical business rules.
- Test database constraints and transactions.
- Run linting, type checking, tests, and builds.
- Do not claim tests passed unless they were executed.
- Report failures and unresolved issues.

## Git Workflow

- Make small, focused changes.
- Do not push to remote repositories without approval.
- Do not overwrite unrelated user changes.
- Do not commit secrets or generated dependencies.
- Request approval before committing changes.

## Working Process

Before implementation:
1. Read the relevant project documentation.
2. Inspect the existing repository.
3. Identify dependencies and potential conflicts.
4. Present an implementation plan.
5. Obtain approval before proceeding.

After implementation:
1. Run relevant verification commands.
2. Summarize completed work.
3. Identify files created or modified.
4. Report decisions, assumptions, and blockers.
5. Provide instructions for manual testing.

## Current Phase

Phases 1-2 and 2a done. Phase 3 - Tasks and weekly planning built (in review). Phase 4 - Maintenance parts 1-3 (routines, history, assets, meters, parts, seasonal schedules) built; only photos remain (docs/IMPLEMENTATION.md v2.0).

Do not begin subsequent phases without approval.
