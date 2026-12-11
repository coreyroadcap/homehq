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

HomeHQ deploys from GitHub with Cloudflare Workers Builds: every push to `main` builds and deploys. One-time setup:

1. **Database.** In the Cloudflare dashboard, open **Storage & Databases → D1**, create a database named `homehq`, and put its id in `wrangler.jsonc`.
2. **Worker.** Open **Workers & Pages → Create → Import a repository**, choose `homehq`, keep the project name `homehq`, set the build command to `npm run build` and the deploy command to `npm run deploy:ci`. The site appears at `homehq.<your-subdomain>.workers.dev`.
3. **Access.** Open the `homehq` Worker's **Access** tab, choose **Protect this Worker behind Access**, pick **All traffic**, and apply. Then in **Zero Trust → Access → Applications**, edit the new application's policy so it allows only the household's email addresses.
4. **Access values.** Copy the application's **Application Audience (AUD) tag** and your team domain (`<team>.cloudflareaccess.com`, under **Zero Trust → Settings**) into `ACCESS_AUD` and `ACCESS_TEAM_DOMAIN` in `wrangler.jsonc`, and push.

Until step 4 is done, every API call is refused, so a half-configured deployment fails closed. Optionally set `ALLOWED_EMAILS` (comma-separated) as an extra check inside the Worker.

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
3. Finish setup. Check the dashboard clock, today and tomorrow lists, and the Sunday–Saturday calendar. Check the layout at phone and display widths. The weather card is labeled sample data, and only opted-in event reminders appear on the dashboard.
4. In **Settings**, set a default profile and choose to return to it on inactivity. Switch profiles, reload, and leave the app idle for five minutes. It should return home and restore the default profile. The Automatic theme uses light from 07:00 through 18:59 in the household time zone.

The household and calendar browser scenario uses port `5174`. `npm run test:e2e:calendar` starts the Worker with a fresh local D1 database in `.wrangler/e2e` and runs the scenario against it.
