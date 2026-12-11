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

## Local development

Use the Ubuntu WSL 2 terminal from the repository directory. Install the Node version in `.nvmrc` with nvm.

```sh
nvm install
nvm use
npm ci
npm run dev
```

Open `http://127.0.0.1:5173`. Household setup and events require the local Supabase stack. The shell can open while Supabase is unconfigured. Use `npm run build` and `npm run preview` to check the built app at `http://127.0.0.1:4173`.

### Docker Desktop on Windows

1. Back up any Docker data you need. Choose **Check for updates** in the Docker Desktop tray menu and install the stable update. If the updater is unavailable, use the official Windows installer for an in-place upgrade. [Docker backup and restore](https://docs.docker.com/desktop/settings-and-maintenance/backup-and-restore/) · [Windows installer](https://docs.docker.com/desktop/setup/install/windows-install/)
2. Start Docker Desktop in Linux container mode. Enable the WSL 2 engine under **Settings → General** if prompted. Under **Settings → Resources → WSL Integration**, enable Ubuntu and apply the changes. [Docker WSL 2 integration](https://docs.docker.com/desktop/features/wsl/)
3. In PowerShell, run `wsl --version` and `wsl -l -v`. Confirm Ubuntu uses WSL 2. In Ubuntu, run the commands below. Confirm the server responds, uses Linux containers, and reports Docker Engine 28.0.0 or later. [Docker loopback publishing](https://docs.docker.com/engine/network/port-publishing/)

```sh
docker version
docker info --format '{{.OSType}}'
docker compose version
docker ps
```

### Local Supabase

Create the dedicated Docker network once. The startup script checks the Docker engine and the network's loopback setting before launching Supabase. Use the npm database commands so Docker receives an explicit loopback address on each published Supabase port.

```sh
docker network create --driver bridge -o com.docker.network.bridge.host_binding_ipv4=127.0.0.1 supabase_network_homehq
npm run db:start
docker ps --filter name=_homehq --format '{{.Names}} {{.Ports}}'
```

Verify that published ports bind to `127.0.0.1`. Open Supabase Studio at `http://127.0.0.1:54323`. The API and PostgreSQL ports are `54321` and `54322`. When a separate LAN device is available, verify those ports and the frontend port are unreachable via the Windows host's LAN address.

To configure the browser client, copy `.env.example` to `.env.local`. Fill in only the local publishable key shown by `npm run db:status`. Keep privileged keys and the database URL out of browser configuration. Restart Vite after editing `.env.local`.

| Command | Purpose |
| --- | --- |
| `npm run db:stop` | Stop the local stack and retain its data |
| `npm run db:cli -- migration new <name>` | Create a timestamped SQL migration |
| `npm run db:migrate` | Apply pending migrations to the local database |
| `npm run db:types` | Generate `src/types/database.generated.ts` from the local public schema |
| `npm run db:test` | Run the local pgTAP tests |

The database scripts disable Supabase CLI telemetry and update checks. [Supabase CLI settings](https://supabase.com/docs/guides/local-development/cli/getting-started#telemetry)

For the migration replay acceptance check, use a fresh disposable local database with only synthetic data. Run `npm run db:cli -- db reset`, then `npm run db:test` and `npm run db:types`. Reset discards the contents of the local database. Keep it separate from regular startup.

## Verification and manual acceptance

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install --with-deps chromium webkit
npm run test:e2e
```

The Foundation browser tests use port `5175` and launch the shell independently of household data. Its projects cover desktop Chromium, Android Chromium, and iPhone and iPad WebKit emulation.

1. Open the home route at desktop, tablet, and phone widths. Check that the layout fits the viewport and the theme selector is easy to tap.
2. Press Tab on a fresh page, activate **Skip to content**, and verify focus moves to the main content.
3. Set **Theme** to Dark and reload. Repeat with Light. Set it to System and change the emulated OS theme while the page stays open.
4. Open `/unknown`, select **Return home**, and confirm the home page appears.
5. Verify the Supabase bindings and check the migration state with `npm run db:migrate` and `npm run db:test`.

### Household and calendar acceptance

1. Open the app and select **Set up household**. Save a household name and IANA time zone. Add members, then refresh between steps and resume. A child with **Show on dashboard** and **Allow profile switching** unchecked can still be associated with events.
2. In **Calendar**, select a day and add a timed event with a weekly repeat and no reminder. Confirm that the same local time appears across a daylight saving change. Edit one occurrence, then try an edit that splits the future series. Add a multi-day all-day event and check the first and last day shown on the calendar.
3. Finish setup. Check the dashboard clock, today and tomorrow lists, and the Sunday–Saturday calendar. Check the layout at phone and display widths. The weather card is labeled sample data, and only opted-in event reminders appear on the dashboard.
4. In **Settings**, set a default profile and choose to return to it on inactivity. Switch profiles, reload, and leave the app idle for five minutes. It should return home and restore the default profile. The Automatic theme uses light from 07:00 through 18:59 in the household time zone.

The Phase 2 browser scenario uses port `5174` and a disposable Supabase project on API port `54421`. To repeat it, copy `supabase/config.jsonc` and the migrations into the `supabase/` folder of a temporary project directory. Set a separate project ID, API port `54421`, database port `54422`, shadow port `54420`, and Studio port `54423`. Set up the project's loopback Docker network and start it through `npm run db:cli -- --workdir <temporary-project> start --network-id <network>`. Supply the fixture's publishable key as `HOMEHQ_E2E_PHASE2_KEY` and set `HOMEHQ_E2E_PHASE2_URL=http://127.0.0.1:54421` before running `npm run test:e2e:phase2`. Start each browser run with an empty disposable database.
