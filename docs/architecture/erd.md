# Mox Market — Entity relationship diagram

> Living ERD. Update it in the same branch as any migration: `tests/contract/erd.test.ts` fails until every model, column, relation and enum in `prisma/schema.prisma` appears here. Seeded by S1.1 (`0000_baseline`); extended by S0.1 (`0001_price_history`), S5.1 (`0002_recommendation_log`), S2.9 (`0003_reference_rates`) and S0.4 (`0004_rls_legacy_tables`, row level security only).

Entity names are the database table names (`@@map`) and attribute names are the database column names (`@map`), not the Prisma field names. An enum-typed attribute's type is the enum's database name (`@@map`); Mermaid's `erDiagram` has no enum construct, so the enums and their values are listed under [Enums](#enums).

| Table | Owner | Notes |
|-------|-------|-------|
| `tracked_cards` | V1, retained until the contract migration | Watchlisted cards. Dropped by F0 W5's contract migration, after S0.3. |
| `price_snapshots` | V1, retained until the contract migration | Wide rows from the V1 cron, watchlisted cards only. Dropped by the same contract migration. |
| `price_history` | F0 (S0.1, `0001_price_history`) | One price per `(scryfall_id, finish, date)`: the composite primary key is both the read path and the ingest's upsert target. No foreign key and no other index. |
| `mtgjson_identifiers` | F0 (S0.1, `0001_price_history`) | MTGJson UUID to Scryfall card ID, loaded whole by the sync. No foreign key. |
| `price_sync_runs` | F0 (S0.1, `0001_price_history`) | One row per ingest or sync run; freshness reads the newest `ok` `cron` or `bulk` run. |
| `recommendation_log` | F5 (S5.1, `0002_recommendation_log`) | One row per user submit or printing/finish switch, written only by the `logRecommendation` Server Action. Engine union values are plain text (no enum type). No foreign key. |
| `reference_rates` | F2 (S2.9, `0003_reference_rates`) | One daily reference rate per `(series, date)`, written only by the daily cron's rate step (Bank of Canada Valet `FXUSDCAD`); read by the result page and the top bar. Unrelated to every other table: no foreign key. |

```mermaid
erDiagram
    tracked_cards ||--o{ price_snapshots : "card_id, ON DELETE CASCADE"
    tracked_cards {
        text id PK "Scryfall card ID"
        text name
        text set
        text set_name
        text collector_number
        timestamp created_at "TIMESTAMP(3), default now()"
    }
    price_snapshots {
        text id PK "cuid()"
        text card_id FK "tracked_cards.id"
        timestamp timestamp "TIMESTAMP(3), default now()"
        float usd "nullable"
        float usd_foil "nullable"
        float eur "nullable"
        float eur_foil "nullable"
        float tix "nullable"
    }
    price_history {
        uuid scryfall_id PK "Scryfall card ID of the printing"
        card_finish finish PK
        date date PK "UTC calendar date"
        int price_cents "integer cents, CHECK > 0"
        timestamptz synced_at "TIMESTAMPTZ(3), default now()"
    }
    mtgjson_identifiers {
        uuid mtgjson_uuid PK "MTGJson card UUID"
        uuid scryfall_id "Scryfall card ID"
        text side "nullable"
        int edhrec_rank "nullable"
        timestamptz loaded_at "TIMESTAMPTZ(3), default now()"
    }
    price_sync_runs {
        serial id PK
        price_sync_trigger trigger
        price_sync_status status
        timestamptz started_at "TIMESTAMPTZ(3), default now()"
        timestamptz finished_at "TIMESTAMPTZ(3), nullable"
        date source_date "MTGJson source date, nullable"
        text source_version "MTGJson version, nullable"
        int rows_written "default 0"
        int rows_pruned "default 0"
        int unmapped_uuids "default 0"
        bigint db_bytes "nullable"
        text error "nullable; the writer caps it at 1,000 characters"
    }
    recommendation_log {
        text id PK "cuid(2), client-generated"
        timestamp created_at "TIMESTAMP(3), default now()"
        text card_id "Scryfall card ID of the printing"
        text set_code
        text finish "requested finish"
        text applied_finish "nullable; null when no price applied"
        int asking_price_cents
        int market_price_cents "nullable"
        text kind "served kind"
        text confidence
        text params_version "PARAMS_VERSION"
        jsonb category "nullable; F4 signals.category"
        text raw_kind "Tier 1 kind"
        text adjusted_kind "nullable; dark Tier 2 kind"
        boolean disagreed "default false"
        timestamp disagreed_at "TIMESTAMP(3), nullable"
        varchar disagree_reason "VARCHAR(200), nullable"
    }
    reference_rates {
        text series PK "FXUSDCAD"
        date date PK "observation date, business days only"
        int rate_e4 "CAD per USD x 10,000, CHECK 5000 to 30000"
        text source "bank-of-canada-valet"
        timestamptz fetched_at "TIMESTAMPTZ(3), default now()"
    }
```

Indexes and settings:

- `price_snapshots_card_id_timestamp_idx` on `price_snapshots (card_id, timestamp)` (V1).
- `price_history_pkey` on `price_history (scryfall_id, finish, date)`, the table's only index.
- `price_sync_runs_status_finished_at_idx` on `price_sync_runs (status, finished_at)`, for the freshness read.
- Hand-added in `0001_price_history` (Prisma's schema cannot express them): `price_history_price_cents_check` `CHECK (price_cents > 0)`, and `price_history`'s `autovacuum_vacuum_scale_factor = 0.02` and `autovacuum_vacuum_insert_scale_factor = 0.02` (C2-A.8), and row level security enabled with no policy on all three F0 tables, so Supabase's `anon` and `authenticated` roles can neither read nor write them while the owning role is unaffected (S0.1 ADV.7). The whole migration is one transaction (S0.1 ADV.2).
- `recommendation_log_created_at_idx` on `recommendation_log (created_at)`, for the daily breaker's count, and `recommendation_log_kind_params_version_idx` on `recommendation_log (kind, params_version)`. `0002_recommendation_log` hand-adds row level security with no policy and runs as one transaction, as `0001` does (S5.1d3).
- `reference_rates_pkey` on `reference_rates (series, date)`, the table's only index, which serves its one read (the newest row on or before a date). `0003_reference_rates` hand-adds `reference_rates_rate_e4_check` `CHECK (rate_e4 BETWEEN 5000 AND 30000)` and row level security with no policy, in one transaction (S2.9d6).
- `0004_rls_legacy_tables` (S0.4) changes no column or index: it turns on row level security, with no policy and no `FORCE`, for V1's `tracked_cards` and `price_snapshots` and for Prisma's own `_prisma_migrations`, so every table in `public` has it on; `prisma/rls-guard.int.test.ts` fails naming any table that does not.

## Enums

| Enum | Values (in order) |
|------|-------------------|
| `card_finish` | `normal`, `foil`, `etched` |
| `price_sync_trigger` | `cron`, `bulk`, `identifiers` |
| `price_sync_status` | `running`, `ok`, `source_stale`, `budget_stop`, `error` |
