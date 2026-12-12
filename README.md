# HomeHQ

Private household management, family coordination,
planning, and property maintenance.

## Documentation

- [Requirements](docs/REQUIREMENTS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Implementation Roadmap](docs/IMPLEMENTATION.md)
- [Development Instructions](AGENTS.md)
- [Implementation Progress](docs/PROGRESS.md)

## Current Phase

Phase 2 - Household and calendar

## How it runs

HomeHQ is one Cloudflare Worker. It serves the built app from `dist/` and answers `/api/*` from a Cloudflare D1 (SQLite) database. Cloudflare Access sits in front of the whole site, and the Worker checks the Access token again on every API call, so household data is never reachable without signing in.

| Folder | Contents |
| --- | --- |
| `src/` | React app |
| `worker/` | Worker API (`index.ts`), Access check (`access.ts`) and data operations (`store.ts`) |
| `shared/` | Types shared by the app and the Worker |
| `migrations/` | D1 schema migrations, applied in order by Wrangler |

## Local development

Day-to-day work happens in this GitHub repository, so a local setup is optional. To run it, install Node 22 (see `.nvmrc`), then:

```sh
npm ci
cp .dev.vars.example .dev.vars   # turns off the Access check for localhost only
npm run db:migrate:local         # creates the local D1 database
npm run dev:api                  # terminal 1: Worker API on 127.0.0.1:8787
npm run dev                      # terminal 2: app on 127.0.0.1:5173
```

Vite forwards `/api` to the Worker. The development bypass in `.dev.vars` only works on localhost and is never deployed.

## Deploying to Cloudflare

GitHub Actions (`.github/workflows/deploy.yml`) checks, builds and deploys every push to `main`, and can be run by hand from the Actions tab. It needs two repository secrets: `CLOUDFLARE_API_TOKEN` (a token from the "Edit Cloudflare Workers" template with **D1: Edit** added) and `CLOUDFLARE_ACCOUNT_ID`.

One-time Cloudflare setup:

1. **Database.** Create a D1 database named `homehq` and put its id in `wrangler.jsonc`.
2. **Access.** On the `homehq` Worker's **Access** tab, protect it with **All traffic**. In Zero Trust, add the One-time PIN login method and set the application's policy to the household's email addresses.
3. **Access values.** Put the application's AUD tag and the team domain in `ACCESS_AUD` and `ACCESS_TEAM_DOMAIN` in `wrangler.jsonc`.

Until step 3 is done, every API call is refused, so a half-configured deployment fails closed. Optionally set `ALLOWED_EMAILS` (comma-separated) as an extra check inside the Worker.

| Command | Purpose |
| --- | --- |
| `npx wrangler d1 migrations create homehq <name>` | Create a new numbered migration |
| `npm run db:migrate:local` | Apply migrations to the local database |
| `npm run db:migrate:remote` | Apply migrations to the Cloudflare database |
| `npm run deploy` | Build, migrate and deploy from a signed-in computer |
| `npm run deploy:ci` | Migrate and deploy (used by Workers Builds after `npm run build`) |

## Verification and manual acceptance

```sh
npm run lint
npm run typecheck
npm test          # includes the Worker data tests against the D1 migrations
npm run build
npx playwright install --with-deps chromium webkit
npm run test:e2e
```

The Foundation browser tests use port `5175` and launch the shell independently of household data. Its projects cover desktop Chromium, Android Chromium, and iPhone and iPad WebKit emulation.

1. Open the home route at desktop, tablet, and phone widths. Check that the layout fits the viewport and the theme selector is easy to tap.
2. Press Tab on a fresh page, activate **Skip to content**, and verify focus moves to the main content.
3. Set **Theme** to Dark and reload. Repeat with Light. Set it to System and change the emulated OS theme while the page stays open.
4. Open `/unknown`, select **Return home**, and confirm the home page appears.

### Household and calendar acceptance

1. Open the app and select **Set up household**. Save a household name and IANA time zone. Add members, then refresh between steps and resume. A child with **Show on dashboard** and **Allow profile switching** unchecked can still be associated with events.
2. In **Calendar**, select a day and add a timed event with a weekly repeat and no reminder. Confirm that the same local time appears across a daylight saving change. Edit one occurrence, then try an edit that splits the future series. Add a multi-day all-day event and check the first and last day shown on the calendar.
3. Finish setup. Check the dashboard clock, today and tomorrow lists, and the Sunday–Saturday calendar. Check the layout at phone and display widths. Choose a weather location in Settings to see the live forecast on the dashboard and Weather page. Only opted-in event reminders appear on the dashboard.
4. In **Settings**, set a default profile and choose to return to it on inactivity. Switch profiles, reload, and leave the app idle for five minutes. It should return home and restore the default profile. Uncheck "Return home after five minutes idle" for a member under Members, switch to that profile, and the app should stay put when idle.

The household and calendar browser scenario uses port `5174`. `npm run test:e2e:calendar` starts the Worker with a fresh local D1 database in `.wrangler/e2e` and runs the scenario against it.
