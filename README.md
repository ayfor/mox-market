# Mox Market

**[Live site](https://mox-market.vercel.app)** (serves V2; every merge to `main` deploys to it)

Mox Market answers one question about a Magic: The Gathering card: *is this asking price a good price?* You enter a card and an asking price. V2 returns a **Buy / Fair / Wait** recommendation with a one-sentence reason built only from observed price facts. V2 has been the live site since 2026-10-30.

What is on `main` today:

- `/` and `/evaluate` are the entry forms: a card name with autocomplete, an asking price and an optional set. Both submit to the result page.
- `/[card]?price=&finish=` is the result page, computed and rendered on the server. It shows the recommendation, its reason, a graph of the stored price history with the asking price drawn as a line, and selectors for the printing and finish. When the price moved sharply, a notice under the recommendation states the move and its span in days.
- Under the reason, a Disagree control sends optional feedback of up to 200 characters. A Server Action logs submitted checks to `recommendation_log`.
- A Share button copies the result's canonical URL. Link previews are text only.
- "Add to list" keeps a check in the browser's `localStorage`, up to 100 cards. `/list` shows the saved checks with a summary of counts and totals. The server stores no list.
- A currency selector in the top bar shows amounts in USD or CAD. CAD uses the Bank of Canada daily rate that the daily cron stores.
- `/sample` only redirects (307) to the demo link `/Esper%20Sentinel?price=74.99`.

The V1 tracked-card dashboard is gone. Its two tables, `tracked_cards` and `price_snapshots`, remain as legacy tables. Only `GET /api/prices/history` still reads them, and no page calls it.

Built by **Twin Spruce Studio** (`@tss/mox-market`).

> **Note:** This project was created as a personal tool and as an exploration of what modern AI tooling can achieve when given a structured local information system as context. The codebase was generated through collaborative AI-assisted development using Claude Code, guided by a knowledge base of project history, design decisions, and technical constraints.

## Getting started

Follow these steps in order from a fresh clone. Nothing else is needed.

### Prerequisites

- [nvm](https://github.com/nvm-sh/nvm) and **Node 22** (pinned in `.nvmrc` and `package.json` `engines`). Next 16, Prisma 7 and the test tooling do not run on Node 18.
- A local **Postgres 16** on `localhost:5432`: [Docker Desktop](https://www.docker.com/products/docker-desktop/) with Compose (recommended; `compose.yaml` defines it), or the [Supabase CLI](https://supabase.com/docs/guides/cli) as an alternative (see Troubleshooting).

### Install

```bash
nvm install
nvm use
npm ci
```

`npm ci` also runs `prisma generate` (the `postinstall` script), which writes the Prisma client to `src/generated/prisma`.

### Environment

```bash
cp .env.example .env
```

`.env.example` holds local placeholders only: both database URLs point at `localhost`, and `CRON_SECRET` is `replace-me`, which the sync route refuses (generate a real one with `openssl rand -hex 32` before you trigger the sync locally; see "Daily price sync"). Never put a production URL or a real secret in any `.env*` file.

| Variable | Read by |
|----------|---------|
| `POSTGRES_PRISMA_URL` | the app at runtime (`src/lib/prisma.ts`, the only name it reads) |
| `POSTGRES_URL_NON_POOLING` | Prisma CLI and migrations (`prisma.config.ts`), integration tests |
| `CRON_SECRET` | the daily sync route `/api/prices/sync-mtgjson` (S0.3), which fails closed: 500 while it is unset, blank, `replace-me`, padded, not printable ASCII or under 32 characters, 401 on a missing or wrong `Authorization: Bearer` header. Josh sets it in Vercel for **Production only** |
| `POSTGRES_SSL_ROOT_CERT` | the app at runtime, for a remote (Supabase) host only: the root certificate, PEM, that the database's certificate must chain to (`src/lib/prisma-pool.ts`). Set in Vercel by Josh (Production step (e)); leave it out of `.env*` locally, where `localhost` uses no TLS |
| `TCGPLAYER_AFFILIATE_LINK_BASE` | the retailer links (S13.1; `src/lib/retailers/config.ts`, server-side only): the Impact link base for TCGplayer, issued at enrollment. Empty, unset or malformed gives no retailer link at all, and the result page then has no "Retailer listings" block. Josh sets it in Vercel after enrollment and after the footer story |
| `ALLOW_PROD_INGEST` | the MTGJson ingest script, path C only (`docs/runbooks/mtgjson-ingest.md`): set to 1 **inline** by Josh on the one production command, never stored in any `.env*` file (a copy there is ignored) |

The affiliate identifier must not be set in Vercel until the footer story has merged: `docs/specs/attribution-footer.md` calls for a fourth footer line at affiliate launch, and S13.1 does not add it (Josh's ruling, 2027-01-02: the footer is a separate story, and it comes first).

### Database

```bash
docker compose up -d --wait db
npx prisma migrate deploy
```

This starts Postgres 16 and applies every migration in `prisma/migrations/`: `0000_baseline` (the legacy V1 `tracked_cards` and `price_snapshots` tables), `0001_price_history` (F0's `price_history`, `mtgjson_identifiers` and `price_sync_runs` tables and their enums), `0002_recommendation_log` (F5's `recommendation_log` table), `0003_reference_rates` (the `reference_rates` table for CAD amounts) and `0004_rls_legacy_tables` (row level security on the tables that still lacked it). Every table in `public` has row level security on. "Database and migrations" below has the detail. The price-history tables start empty, so every card reads `insufficient_data` until you load them with the MTGJson ingest's path B (see "MTGJson price history" below).

### Run

```bash
npm run dev        # http://localhost:3000
npm test           # Vitest: unit (with type tests), component and integration projects
npm run lint       # ESLint 9 flat config
npm run typecheck  # tsc over the whole project, tests included
npm run build      # prisma generate + next build
npm run test:report  # writes docs/test-report.md, grouped by feature
```

Integration tests (`*.int.test.ts`) create and drop their own scratch database on the server named by `POSTGRES_URL_NON_POOLING`, and refuse any host other than `localhost` or `127.0.0.1`. If no local Postgres answers within 3 seconds they skip with a warning; in CI (`CI=true`) they fail instead.

### Troubleshooting

| Symptom | Fix |
|---------|-----|
| `SyntaxError`, `Unsupported engine` or `Prisma only supports Node.js >= 20.19` | You are on the default Node 18. Run `nvm use` in this directory first (every new shell). |
| `P1001: Can't reach database server at localhost:5432` | Postgres is not running: `docker compose up -d --wait db`, then retry. |
| `docker compose up` fails with `port is already allocated` on 5432 | Another Postgres holds the port. Stop it (`brew services stop postgresql@14`, or the EDB `postgresql-14` launch daemon: `sudo launchctl unload /Library/LaunchDaemons/postgresql-14.plist`), then retry. Check with `lsof -nP -iTCP:5432 -sTCP:LISTEN`. |
| Supabase CLI instead of Docker Compose | `supabase start` serves Postgres on port **54322**: change both URLs in `.env` to `postgresql://postgres:postgres@localhost:54322/postgres`. |
| `migrate guard: refused ... ALLOW_PROD_MIGRATE=1` | A Prisma command that can connect pointed at a Supabase host, possibly through a `?host=` parameter or the shadow database URL. Fix your `.env` to use localhost. A refusal naming a `host query parameter` means a `?host=` points somewhere other than `localhost`, `127.0.0.1` or a socket directory: remove it. Only Josh's production steps (below) set the flag, inline. Known limit: `prisma --config <other file>` never loads `prisma.config.ts`, so it bypasses the guard; never do that against production. |
| `Error: POSTGRES_PRISMA_URL unset` | The app reads only `POSTGRES_PRISMA_URL`: `cp .env.example .env` (or export it), then rerun. `DATABASE_URL` is not read. |
| `[evaluation] history_read_failed: Error [POSTGRES_PRISMA_URL_UNSET]` (and `freshness_read_failed`) on every result page | `npm run dev` started without a database URL, so result pages fall back to "Price history temporarily unavailable". `cp .env.example .env`, start Postgres, `npx prisma migrate deploy`, then restart `npm run dev`. |
| `P3005: The database schema is not empty` | `migrate deploy` found tables that no migration created (for example from a schema created before Migrate). Locally, drop and recreate the dev database: `docker compose down -v && docker compose up -d --wait db`, then `npx prisma migrate deploy`. Never do this against production. |

## Local startup

Getting started is the one-time setup. Run this routine at the start of every session: a new shell, after a reboot, or after pulling `main`. Only step 2 depends on where your Postgres runs.

1. Use Node 22 in this shell:

   ```bash
   nvm use
   ```

2. Start Postgres for your setup. Use one setup at a time: they all listen on a local port, and `.env` names one of them.

   | Setup | Start | Stop | Where the data lives |
   |-------|-------|------|----------------------|
   | Docker Compose (Getting started) | `docker compose up -d --wait db` | `docker compose stop db` | the `mox-market-pg` volume, kept across restarts |
   | Supabase CLI | `supabase start` (port 54322; set both `.env` URLs as in Troubleshooting) | `supabase stop` | Supabase's Docker volumes, kept across restarts |
   | Native Postgres 14 or later (Homebrew, EDB, Postgres.app) | `pg_ctl -D ~/.mox-market/pgdata -l ~/.mox-market/pg.log start` | `pg_ctl -D ~/.mox-market/pgdata stop` | the data directory, which must not be under `/tmp` or `/private/tmp`: macOS clears those, and the database goes with them |

3. Check that the database answers and its migrations are current:

   ```bash
   npx prisma migrate status
   ```

   "Database schema is up to date!" means go on. A pending migration (after you pull a branch that adds one) means run `npx prisma migrate deploy`. `P1001: Can't reach database server` means Postgres is not running: go back to step 2.

4. Start the app:

   ```bash
   npm run dev        # http://localhost:3000
   ```

   The first lines must include `- Environments: .env`. If they do not, `.env` is missing (`cp .env.example .env`), and every result page logs `[evaluation] history_read_failed: Error [POSTGRES_PRISMA_URL_UNSET]`.

5. Check the price history: open http://localhost:3000/Esper%20Sentinel?price=74.99.
   - A Buy, Fair or Wait badge: the history is loaded.
   - "No price history yet for this printing.": the tables are empty. Load them (below).
   - "Price data is temporarily out of date.": the last load finished over 48 hours ago. Nothing runs the daily sync locally, so refresh (below).

   To load or refresh, first read the cache's date: `grep -oE '"date": *"[0-9-]+"' .cache/mtgjson/Meta.json | head -1`. If it is today's UTC date, run path B. Otherwise, or if the file is missing, run path A, which downloads today's files, and then path B (MTGJson price history, below). Each took about five minutes on an idle Mac. Never run path B alone on an older cache: the banner and the "newest … ago" history line measure when rows were loaded, not the prices' date, so a load from an old cache makes stale prices look current.

At the end of the session, stop `npm run dev` with Ctrl+C, then stop Postgres with your setup's command from step 2.

### Native Postgres, first time

Without Docker, create the data directory once. Use a path outside `/tmp`; `~/.mox-market/pgdata` matches the table above. `-A trust` is for a database that listens on `localhost` only, as configured here; the passwords in `.env` are then ignored.

```bash
initdb -D ~/.mox-market/pgdata -U postgres -A trust --encoding=UTF8 --locale=C
printf "listen_addresses = 'localhost'\nport = 5432\n" >> ~/.mox-market/pgdata/postgresql.conf
pg_ctl -D ~/.mox-market/pgdata -l ~/.mox-market/pg.log start
createdb -h localhost -U postgres mox_market
npx prisma migrate deploy
```

If `initdb` and `pg_ctl` are not on your `PATH`, use their full paths (EDB installs them in `/Library/PostgreSQL/<version>/bin`).

## Database and migrations

Prisma Migrate is the only schema tool (ruling C1.01 = A). Migrations live in `prisma/migrations/` and are numbered `0000_baseline` (S1.1), `0001_price_history` (S0.1), `0002_recommendation_log` (S5.1), `0003_reference_rates` (S2.9), `0004_rls_legacy_tables` (S0.4): five migrations. `0002` creates F5's `recommendation_log` table, which the result page's `logRecommendation` Server Action writes. `0003` creates the reference-rate table `reference_rates`, which the daily cron's rate step writes and the result page reads for its CAD amounts. `0004` turns on row level security for `tracked_cards`, `price_snapshots` and `_prisma_migrations`, the three `public` tables the earlier migrations left open, so every table in `public` now has it on (a guard test, `prisma/rls-guard.int.test.ts`, fails naming any table that does not). Apply them locally with:

```bash
npx prisma migrate deploy
```

Agents and CI only ever migrate a local database. `prisma.config.ts` runs a guard (`prisma/migrate-guard.ts`) that refuses every Prisma command that can connect when any host it would reach is `*.supabase.co` or `*.pooler.supabase.com`, unless `ALLOW_PROD_MIGRATE=1` is set. It checks the URL's hostname, any `?host=` parameter (which overrides the hostname), every `--url` value and, for commands that use one, the shadow database URL; a URL with `hostaddr=`, an empty host, or a `?host=` naming anything but `localhost`, `127.0.0.1` or a socket directory is refused outright, flag or not (put a remote host in the URL itself). The flag is set **inline** for one command and **never stored in any `.env*` file**; a copy in `.env` is ignored. The living ER diagram is `docs/architecture/erd.md`.

### Read-only role (production, outside the migrations)

Production has one database role that no migration creates: `bitey-agent-read`. Josh created it in the Supabase dashboard on 2026-12-15 so that Bitey can check production facts (for example whether `recommendation_log` receives rows, or whether the daily sync stored a rate) without the owner's credentials. `AGENTS.md` (Agent hard limits, Production reads) says who may use it and how. Prisma does not track roles, grants or policies, so `prisma migrate diff` reports no difference with or without it, and a database rebuilt from the migrations does not have it. To recreate it: add the role in the dashboard with only "User can login" enabled, set a password, then run this in the SQL editor:

```sql
grant usage on schema public to "bitey-agent-read";
grant select on
  public.price_history,
  public.price_sync_runs,
  public.mtgjson_identifiers,
  public.reference_rates
to "bitey-agent-read";
-- recommendation_log by column: everything except disagree_reason, the one
-- column of visitor-written text (S5.2: written once, never read back).
grant select (id, created_at, card_id, set_code, finish, applied_finish,
  asking_price_cents, market_price_cents, kind, confidence, params_version,
  category, raw_kind, adjusted_kind, disagreed, disagreed_at)
on public.recommendation_log to "bitey-agent-read";

create policy "bitey_agent_read" on public.recommendation_log
  for select to "bitey-agent-read" using (true);
create policy "bitey_agent_read" on public.price_history
  for select to "bitey-agent-read" using (true);
create policy "bitey_agent_read" on public.price_sync_runs
  for select to "bitey-agent-read" using (true);
create policy "bitey_agent_read" on public.mtgjson_identifiers
  for select to "bitey-agent-read" using (true);
create policy "bitey_agent_read" on public.reference_rates
  for select to "bitey-agent-read" using (true);

alter role "bitey-agent-read" set default_transaction_read_only = on;
alter role "bitey-agent-read" set statement_timeout = '10s';
```

The two role settings are defaults that the role itself could override with `SET`; what prevents writes is that the role holds only `SELECT`. The role connects through the session pooler (`*.pooler.supabase.com`, port 5432, user `bitey-agent-read.<project ref>`) over TLS. Confirm the settings once through that URL: `show default_transaction_read_only; show statement_timeout;` should print `on` and `10s`. This one-time check in the SQL editor should return false in every column:

```sql
select has_schema_privilege('bitey-agent-read','public','CREATE'), has_table_privilege('bitey-agent-read','public.tracked_cards','SELECT'),
       rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication
  from pg_roles where rolname = 'bitey-agent-read';
```

The policies name this role only, so Supabase's `anon` and `authenticated` roles still read nothing through the Data API. `tracked_cards`, `price_snapshots` and `_prisma_migrations` are left out on purpose. So is `recommendation_log.disagree_reason`: `select *` on that table fails for this role by design, and a new column is unreadable until it is added to the grant. Because five tables now carry a policy, the Security Advisor shows three `rls_enabled_no_policy` notices in place of the eight that the `0004` section below expects. To remove the role: run `drop policy "bitey_agent_read" on public.<table>;` for each of the five tables, then `revoke all on all tables in schema public from "bitey-agent-read"` and `revoke usage on schema public from "bitey-agent-read"`, delete the role in the dashboard, delete `~/.config/mox-market/readonly.env`, and remove the Production reads bullet from `AGENTS.md`.

### Production (Josh only, after the S0.1 merge, before production deploys resume)

Production's schema was created before Prisma Migrate owned it, so it is baselined once (S1.1's `0000_baseline`), and then `0001_price_history` is applied. `0001` is additive: it creates F0's three tables and their enums, turns on row level security for them, and leaves V1's tables untouched, so `0001` needs no `pg_dump`. That exemption covers `0001` only: any later migration that drops, renames or rewrites anything needs a manual `pg_dump` first (AGENTS.md, Migrations). `0001` runs in one transaction, so it applies completely or not at all. Josh runs the steps below in order, after the S0.1 merge and before production deploys resume, from a checkout of the S0.1 merge commit (`git switch --detach <the S0.1 merge commit>`), so no later migration is pending. Run from Josh's laptop; the URL is typed at a hidden prompt, so it never reaches shell history or any `.env*` file, and `ALLOW_PROD_MIGRATE=1` is set inline on each command:

```bash
read -rs 'PROD_DB_URL?Production session-pooler URL (host *.pooler.supabase.com, port 5432): '; echo
git show 9a2837b:prisma/schema.prisma > "${TMPDIR:-/tmp}/schema-0000.prisma"   # the baseline-era schema (S1.1 merge)
# (a) Read-only: production against the baseline-era schema.
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate diff --from-config-datasource --to-schema "${TMPDIR:-/tmp}/schema-0000.prisma"
# expect "No difference detected." Any difference: stop, resolve nothing, ask Bitey.
# (b) Record the baseline as applied (no DDL).
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate resolve --applied 0000_baseline
# (c0) Pre-check: this checkout holds exactly the two migrations, and production has only 0001 pending.
test "$(ls -1 prisma/migrations | grep -E '^[0-9]{4}_' | tr '\n' ' ')" = "0000_baseline 0001_price_history " && echo "migrations: OK" || echo "STOP: this checkout has other migrations"
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate status
# expect "migrations: OK", and status naming 0001_price_history as the only migration not yet applied. Anything else: stop, apply nothing, ask Bitey.
# (c) Apply 0001_price_history (additive, one transaction).
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate deploy
# (d) Confirm: both migrations applied, and production matches the schema.
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate status
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma
# expect "No difference detected."
unset PROD_DB_URL
```

Step (a) compares against the baseline-era schema because `prisma/schema.prisma` now also holds F0's tables, which production lacks until step (c). Use the session-pooler string (port 5432). Never use the transaction pooler (6543), and use the direct `db.<ref>.supabase.co` host only on an IPv6 network. `resolve` runs no DDL: it creates `_prisma_migrations` and records one row. To undo it before step (c), delete that row (`DELETE FROM _prisma_migrations WHERE migration_name = '0000_baseline'`). Until step (c) runs, preview deployments, which share the production database, show "Price history temporarily unavailable" on every result.

**After step (d)**, in the Supabase dashboard: the Security Advisor lists no `rls_disabled_in_public` finding for `price_history`, `mtgjson_identifiers` or `price_sync_runs` (V1's two tables may still be listed; they predate this story).

**If step (c) fails:** stop. Because `0001` is one transaction, none of its objects is left behind; Prisma marks the migration failed, and a second deploy refuses with P3009. With the same inline prefix, run `migrate status` to confirm, then `migrate resolve --rolled-back 0001_price_history`, find the cause with Bitey, and only then re-run step (c). Prisma may print "current transaction is aborted" instead of the first error. Never use `migrate resolve --applied 0001_price_history` unless all three tables, their enums, the CHECK, both autovacuum settings and row level security are present.

**(e) Runtime read path, before production deploys resume.** Steps (a) to (d) go through the Prisma CLI, which encrypts but does not verify the server certificate. The app's runtime client (`src/lib/prisma-pool.ts`) always verifies a remote host's certificate and host name, and Supabase signs its certificates with its own root CA, which Node does not trust by default. So: download that root certificate from the Supabase dashboard (Database settings, SSL configuration), set its PEM text as `POSTGRES_SSL_ROOT_CERT` in Vercel for Production and Preview, redeploy a preview, and open `/Esper%20Sentinel?price=74.99` there. Expect "No price history yet for this printing." (the tables stay empty until Josh's path C ingest, `docs/runbooks/mtgjson-ingest.md`), not "Price history temporarily unavailable", and no `history_read_failed` or `freshness_read_failed` line in the function logs. A failure line ends with its codes: `TlsConnectionError` means the certificate is missing or wrong, `TableDoesNotExist 42P01` means step (c) has not reached that database.

### Production: `0002_recommendation_log` (Josh only, before the S5.1 merge)

`0002` is additive: it creates F5's `recommendation_log` table and its two indexes, turns on row level security for it, and touches no other table, so `0002` needs no `pg_dump`. It runs in one transaction, so it applies completely or not at all. Production is live and every merge to `main` deploys, so `0002` is applied before the S5.1 PR merges: Josh runs the steps below from a checkout of the S5.1 PR head (`git switch --detach <the S5.1 PR head commit>`), then ticks the PR's checkbox, and only then does Bitey merge. Until then the PR stays unmerged; if code that writes the log ever reached production first, each write would fail soft (`write_failed`, `42P01`) and the result page would be unchanged. Run from Josh's laptop; the URL is typed at a hidden prompt, and `ALLOW_PROD_MIGRATE=1` is set inline on each command:

```bash
read -rs 'PROD_DB_URL?Production session-pooler URL (host *.pooler.supabase.com, port 5432): '; echo
# (c0) Pre-check: this checkout holds exactly the three migrations, and production has only 0002 pending.
test "$(ls -1 prisma/migrations | grep -E '^[0-9]{4}_' | tr '\n' ' ')" = "0000_baseline 0001_price_history 0002_recommendation_log " && echo "migrations: OK" || echo "STOP: this checkout has other migrations"
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate status
# expect "migrations: OK", and status naming 0002_recommendation_log as the only migration not yet applied. Anything else: stop, apply nothing, ask Bitey.
# (c) Apply 0002_recommendation_log (additive, one transaction).
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate deploy
# (d) Confirm: all three migrations applied, and production matches the schema.
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate status
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma
# expect "No difference detected."
unset PROD_DB_URL
```

**After step (d)**, in the Supabase dashboard: the Security Advisor lists no `rls_disabled_in_public` finding for `recommendation_log`.

**If step (c) fails:** stop. Because `0002` is one transaction, nothing is left behind; Prisma marks it failed and a second deploy refuses with P3009. With the same inline prefix, run `migrate status` to confirm, then `migrate resolve --rolled-back 0002_recommendation_log`, find the cause with Bitey, and only then re-run step (c).

### Production: `0003_reference_rates` (Josh only, before the S2.9 merge)

`0003` is additive: it creates the `reference_rates` table with its primary key and a CHECK on the rate, turns on row level security for it, and touches no other table, so `0003` needs no `pg_dump`. It runs in one transaction, so it applies completely or not at all. Either order is safe: S2.9's code treats a missing table as no rate (USD as before, CAD shown disabled with its reason, and the cron's rate step reports `db_failed` without changing its status), so code reaching production first breaks nothing. The recommended order is still migration first: Josh runs the steps below from a checkout of the S2.9 PR head (`git switch --detach <the S2.9 PR head commit>`), then Bitey merges, and the next 17:00 UTC cron fills the table. Run from Josh's laptop; the URL is typed at a hidden prompt, and `ALLOW_PROD_MIGRATE=1` is set inline on each command:

```bash
read -rs 'PROD_DB_URL?Production session-pooler URL (host *.pooler.supabase.com, port 5432): '; echo
# (c0) Pre-check: this checkout holds exactly the four migrations, and production has only 0003 pending.
test "$(ls -1 prisma/migrations | grep -E '^[0-9]{4}_' | tr '\n' ' ')" = "0000_baseline 0001_price_history 0002_recommendation_log 0003_reference_rates " && echo "migrations: OK" || echo "STOP: this checkout has other migrations"
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate status
# expect "migrations: OK", and status naming 0003_reference_rates as the only migration not yet applied. Anything else: stop, apply nothing, ask Bitey.
# (c) Apply 0003_reference_rates (additive, one transaction).
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate deploy
# (d) Confirm: all four migrations applied, and production matches the schema.
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate status
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma
# expect "No difference detected."
unset PROD_DB_URL
```

**After step (d)**, in the Supabase dashboard: the Security Advisor lists no `rls_disabled_in_public` finding for `reference_rates`.

**If step (c) fails:** stop. Because `0003` is one transaction, nothing is left behind; Prisma marks it failed and a second deploy refuses with P3009. With the same inline prefix, run `migrate status` to confirm, then `migrate resolve --rolled-back 0003_reference_rates`, find the cause with Bitey, and only then re-run step (c).

### Production: `0004_rls_legacy_tables` (Josh only, after the S0.4 merge)

`0004` turns on row level security, with no policy and without `FORCE`, for `tracked_cards`, `price_snapshots` and `_prisma_migrations`. It changes no data and no column, so `0004` needs no `pg_dump`, and it runs in one transaction, so it applies completely or not at all. Supabase's `anon` and `authenticated` roles then can neither read nor write those tables through the Data API. The app and Prisma connect as the owning `postgres` role, which row level security does not apply to, so the app behaves the same before and after `0004`: merging does not apply it, and Josh applies it whenever convenient. Run from Josh's laptop, from a checkout of the S0.4 merge commit; the URL is typed at a hidden prompt, and `ALLOW_PROD_MIGRATE=1` is set inline on each command. If `0003_reference_rates` is not yet applied in production, apply it first with its own steps above; (c0) shows it.

```bash
read -rs 'PROD_DB_URL?Production session-pooler URL (host *.pooler.supabase.com, port 5432): '; echo
git switch --detach <the S0.4 merge commit>
# Host checks (AGENTS.md, Databases): only the hidden-prompt variable points at Supabase.
{ env; cat .env* 2>/dev/null; } | grep -oE 'postgres(ql)?://[^[:space:]"]+' | sed -E 's#^[^@]*@##; s#[:/?].*##' | sort -u
{ env; cat .env* 2>/dev/null; } | grep -oE 'postgres(ql)?://[^[:space:]"]+' | grep -oiE '[?&]host(addr)?=[^&#]*' | sort -u
# (c0) Pre-check: this checkout holds exactly the five migrations, and production has only 0004 pending.
test "$(ls -1 prisma/migrations | grep -E '^[0-9]{4}_' | tr '\n' ' ')" = "0000_baseline 0001_price_history 0002_recommendation_log 0003_reference_rates 0004_rls_legacy_tables " && echo "migrations: OK" || echo "STOP: this checkout has other migrations"
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate status
# expect "migrations: OK", and status naming 0004_rls_legacy_tables as the only migration not yet applied. Anything else: stop, apply nothing, ask Bitey.
# (c1) Read-only, in the Supabase SQL editor: every public table is owned by postgres.
#   SELECT tablename, tableowner FROM pg_tables WHERE schemaname = 'public' ORDER BY 1;
# expect eight rows, tableowner postgres on each. Any other owner: stop, ask Bitey.
# (c) Apply 0004_rls_legacy_tables (one transaction; changes no data and no column, so no pg_dump).
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate deploy
# (d) Confirm: all five migrations applied, and no drift.
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate status
POSTGRES_URL_NON_POOLING="$PROD_DB_URL" ALLOW_PROD_MIGRATE=1 npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma
# expect "Database schema is up to date!" and "No difference detected."
unset PROD_DB_URL
```

**After step (d)**, run this zero-row check in the Supabase SQL editor. Expect zero rows:

```sql
SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity;
```

A view, materialized view, foreign table or `SECURITY DEFINER` function in `public` reads as its owner, so it would expose rows that row level security hides on the table itself. None exists today, and the guard test fails on any a later migration adds. This second check, also in the SQL editor, should return zero rows too:

```sql
SELECT c.relname, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'public' AND c.relkind IN ('v','m','f')
   AND NOT (c.relkind = 'v' AND 'security_invoker=true' = ANY (coalesce(c.reloptions, '{}')))
UNION ALL
SELECT p.proname, 'function' FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.prosecdef;
```

Then re-run the Security Advisor (dashboard, Advisors, Security). It also covers objects created outside migrations (for example `security_definer_view`). Expect no `rls_disabled_in_public` finding. Eight `rls_enabled_no_policy` notices at INFO level are expected and intended: no policy means deny-all for `anon` and `authenticated`.

**During step (c)**, run nothing else against production (no second migrate command, no Table Editor open on `_prisma_migrations`, `tracked_cards` or `price_snapshots`). Each `ALTER TABLE` waits for any open transaction on its table; nothing in the live app touches these three, so in practice the deploy takes about a second. `0004` sets `lock_timeout` to 10 s inside its transaction, so if another session holds one of the three, the deploy fails after about 10 s with nothing changed (Prisma may print "current transaction is aborted"); then follow the failure steps below. Do not press Ctrl-C. One Ctrl-C is ignored; a second exits the CLI but leaves its statement running on the server, still holding Prisma's advisory lock, so `migrate resolve` would time out with P1002 until that statement ends (it ends by itself within the same 10 s). If the CLI was interrupted anyway, run this read-only query in the SQL editor until it returns zero rows (end a stuck row with `SELECT pg_terminate_backend(<pid>);`), confirm with the zero-row check below that the three tables are still listed as open, and only then follow the failure steps:

```sql
SELECT pid, state, wait_event_type, left(query, 80) AS query FROM pg_stat_activity
 WHERE pid <> pg_backend_pid()
   AND (query ILIKE '%ENABLE ROW LEVEL SECURITY%'
        OR pid IN (SELECT pid FROM pg_locks WHERE locktype = 'advisory' AND objid = 72707369));
```

**If step (c) fails:** stop. Because `0004` is one transaction, no table changed; Prisma marks it failed and a second deploy refuses with P3009. With the same inline prefix, run `migrate status` to confirm, then `migrate resolve --rolled-back 0004_rls_legacy_tables`, find the cause with Bitey, and only then re-run step (c). Prisma may print "current transaction is aborted" instead of the first error. A `42501 must be owner of table` error means a table is not owned by the role applying the migration; (c1) should have caught it.

**Rollback** (SQL editor), only if something that reads these tables breaks after the apply:

```sql
BEGIN;
ALTER TABLE "tracked_cards" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "price_snapshots" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "_prisma_migrations" DISABLE ROW LEVEL SECURITY;
COMMIT;
```

The rollback changes no data and leaves `0004` recorded as applied, which Prisma cannot detect (its drift diff ignores row level security). Re-applying later is a new migration or, with Bitey, deleting the `0004` row and re-running step (c).

## MTGJson price history

F0's history (`price_history`, `mtgjson_identifiers`, `price_sync_runs`) is loaded from MTGJson v5 by `scripts/ingest-mtgjson-history.ts`: paper TCGplayer retail USD only, the last 31 UTC dates, gated, in integer cents (`docs/architecture/data-provenance.md`). The full procedure, including production, is the runbook: [`docs/runbooks/mtgjson-ingest.md`](docs/runbooks/mtgjson-ingest.md).

```bash
npx tsx scripts/ingest-mtgjson-history.ts --dry-run                         # path A: download into .cache/mtgjson, report, no database
npx tsx scripts/ingest-mtgjson-history.ts --source-dir .cache/mtgjson       # path B: load your local database (localhost only)
```

Path B writes to `POSTGRES_URL_NON_POOLING` and refuses any host but `localhost` or `127.0.0.1`. It takes about four minutes on an idle machine (75 minutes were measured on a heavily loaded laptop) and ≈285 MB of database space. Path C (production) is Josh's alone.

## Daily price sync

After the bulk load, one Vercel cron keeps the history current: `vercel.json` calls `GET /api/prices/sync-mtgjson` daily at `0 17 * * *` (17:00 UTC, after MTGJson publishes the day's prices). The route (`src/app/api/prices/sync-mtgjson/route.ts`, `src/lib/mtgjson/sync.ts`) downloads `Meta.json` and `AllPricesToday.json.gz` into a per-run temporary directory, maps the day's TCGplayer retail prices through `mtgjson_identifiers` with the same parser, gate and integer-cent conversion as the bulk load, upserts them, prunes dates older than today − 30, and records one `cron` row in `price_sync_runs` (`ok`, `source_stale` when MTGJson has not published today's file, `budget_stop` over 450 MB, or `error`). Only an `ok` run counts as fresh for the result page.

The same request also runs a reference-rate step (`src/lib/currency/rate-sync.ts`), concurrently with the price sync. It fetches the Bank of Canada FXUSDCAD observations and upserts them into `reference_rates`, which the CAD display reads. It deletes nothing, so a failed day keeps the last good rate. Its outcome is reported in the response body as `referenceRate` and never sets the HTTP status.

The route is the one GET handler allowed to write (Standards' narrow cron exception), so it fails closed on `CRON_SECRET` before anything else runs:

- `CRON_SECRET` unset, blank, the `.env.example` placeholder, or not a usable secret (surrounding whitespace such as a pasted newline, a character outside printable ASCII, or fewer than 32 characters): **500**, with no database query and no download. The function log names which.
- A missing or wrong `Authorization: Bearer <CRON_SECRET>` header: **401**, likewise. The header is compared in constant time.
- Outside Vercel Production (`VERCEL_ENV` is not `production`), a `POSTGRES_PRISMA_URL` that can reach any host but `localhost` or `127.0.0.1` (its hostname, a `host=` parameter, or any `hostaddr=`): **500** before the database client loads, so a local run with a pulled production URL never writes production rows. Vercel exposes `VERCEL_ENV` to functions (the project's "Automatically expose System Environment Variables" is on; read-only check, 2026-10-11).
- Every method but GET answers 405.

Vercel Cron sends the header itself once the variable is set. `CRON_SECRET` goes in Vercel **Production only**, never Preview or Development, because previews share the production database: a preview carrying the secret would let unreviewed preview code write production rows.

To trigger it locally (your local database only; it downloads ≈5.5 MB from MTGJson), first run AGENTS.md's two host checks: the first must print only `localhost` or `127.0.0.1`, the second nothing.

```bash
{ env; cat .env* 2>/dev/null; } | grep -oE 'postgres(ql)?://[^[:space:]"]+' | sed -E 's#^[^@]*@##; s#[:/?].*##' | sort -u
{ env; cat .env* 2>/dev/null; } | grep -oE 'postgres(ql)?://[^[:space:]"]+' | grep -oiE '[?&]host(addr)?=[^&#]*' | sort -u
export CRON_SECRET="$(openssl rand -hex 32)"   # never the placeholder, never a production value
npm run build
npm run start & sleep 5                         # POSTGRES_PRISMA_URL must point at localhost
curl -i -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/prices/sync-mtgjson
kill %1
```

Never call the route on a deployed URL: production runs it from the cron alone.

### Production rollout (Josh only)

The canonical order is the runbook's [production rollout order](docs/runbooks/mtgjson-ingest.md#production-rollout-order); path C's own commands live there and nowhere else. In short, before production deploys resume:

0. Before the first production deploy: README "Production" steps (a) to (d), then step (e), `POSTGRES_SSL_ROOT_CERT` in Vercel with the preview smoke check. The sync writes through the same verified-TLS client, so these come first.
1. Set `CRON_SECRET` in Vercel **Production only**, before production deploys resume. Until then the route answers 500 and writes nothing, previews included. Use at least 32 printable ASCII characters (`openssl rand -hex 32` gives 64) with no trailing newline: paste it into the dashboard, or pipe it with `printf '%s'`, never `echo`. A padded, non-ASCII or short value answers 500 every day.
2. Resume production deploys after S0.3 is merged and Josh signs off, and confirm a production deployment containing `/api/prices/sync-mtgjson` is live.
3. The same UTC day: path C, identifiers then prices, with the runbook's preconditions.
4. The next day: confirm a cron `ok` run whose `rows_written` is within 10% of the dry-run's rows/day. Then the keep-awake reminder can stop.

The Vercel Firewall rule that denies V1's retired snapshot route stays in place until a production deployment without that route is live (step 2), then Josh removes it; the runbook names the path.

## MCP server

`/api/mcp` is a read-only [Model Context Protocol](https://modelcontextprotocol.io) endpoint, so an AI assistant can ask Mox Market for a verdict the way the result page gives one. It speaks Streamable HTTP, stateless: the 2026-07-28 revision and 2025-era clients both work, over `POST` only.

The kill switch comes first. `MCP_ENABLED` is unset by default, and every method on `/api/mcp` answers 404 until Josh sets `MCP_ENABLED=1` in Vercel Production. The value must be exactly `1`: `true`, `0`, an empty value or one with spaces is off. Turning it off needs no deploy beyond the env change and a redeploy.

Two tools, both read-only:

- `evaluate_price` takes a card name, an asking price, and optionally `currency` (`usd` or `cad`), `finish` (`normal` or `foil`) and `printing` (an id from `find_printings`). It answers the result page's verdict, confidence, reason, notices, market price, source line, disclaimer and the result page's URL.
- `find_printings` takes a card name and lists its printings, each with the id `evaluate_price` accepts.

A Streamable HTTP client is configured with the entry below. No real MCP client has been connected yet: the endpoint was proven with curl and hand-built requests, and one real client run is a check before the switch is set. Two kinds of client are refused. A browser-based client (for example the MCP Inspector in direct-connection mode) fails its CORS preflight, since `OPTIONS` answers 405 with no CORS headers. A client that sends an `Origin` other than the live site or a localhost name gets 403.

```json
{ "mox-market": { "url": "https://mox-market.vercel.app/api/mcp" } }
```

A stdio-only client goes through `mcp-remote`:

```json
{
  "mox-market": {
    "command": "npx",
    "args": ["mcp-remote", "https://mox-market.vercel.app/api/mcp"]
  }
}
```

Limits: 30 tool calls a rolling minute per server instance (reset on a cold start, shared by every caller), a 64 KiB request body, and a 1 second cap on the Scryfall queue. The per-instance limit is a backstop, and one busy client can spend it for everyone on that instance. A per-IP Vercel Firewall rate-limit rule on `/api/mcp` is proposed but not configured; it is a merge gate, and Josh adds it before setting the switch. Nothing on this endpoint writes to the database or sets a cookie.

## Stack

- **Next.js 16** (App Router) + React 19 + TypeScript, on **Node 22**
- **Tailwind CSS 4** with the Mox jewel palette (`src/app/tokens.css`)
- **Prisma 7** + Postgres (Supabase in production, Postgres 16 locally and in CI)
- **Scryfall API** for card data and the current price; **MTGJson v5** for the stored price history (both TCGplayer-sourced); the **Bank of Canada** Valet API for the daily USD to CAD rate
- **Vitest 4** + React Testing Library, **ESLint 9**, GitHub Actions CI (`lint + build + test`) and a smoke probe of the live site (`docs/runbooks/smoke-probe.md`)
- **Vercel** hosting, with one daily cron (`/api/prices/sync-mtgjson`, 17:00 UTC)

## License

MIT
