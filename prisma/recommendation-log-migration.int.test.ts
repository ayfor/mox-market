// S5.1 T2 (AC-1; S5.1d3) and T3's database half (AC-4): 0002_recommendation_log
// deployed into an empty local Postgres. Runs on scratch databases on the
// server named by POSTGRES_URL_NON_POOLING (localhost only), dropped
// afterwards (S0.1d10). Unreachable server: fails when CI=true, skips with a
// warning otherwise.
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { withClient } from "../tests/helpers/local-db";
import { migratedScratch, withV1RowSecurity } from "../tests/helpers/log-db";
import {
  CI_UNREACHABLE_TEST,
  createScratchDatabase,
  dropScratchDatabase,
  IN_CI,
  prismaCli,
  probeScratchServer,
  type ScratchDatabase,
} from "../tests/helpers/scratch-db";

const server = await probeScratchServer();

const EARLIER_TABLES = [
  "mtgjson_identifiers",
  "price_history",
  "price_snapshots",
  "price_sync_runs",
  "tracked_cards",
];

interface Column {
  column_name: string;
  data_type: string;
  is_nullable: "YES" | "NO";
  column_default: string | null;
  character_maximum_length: number | null;
  datetime_precision: number | null;
}

const col = (
  column_name: string,
  data_type: string,
  nullable: boolean,
  column_default: string | null = null,
  extra: { length?: number; precision?: number } = {},
): Column => ({
  column_name,
  data_type,
  is_nullable: nullable ? "YES" : "NO",
  column_default,
  character_maximum_length: extra.length ?? null,
  datetime_precision: extra.precision ?? null,
});
const TS = "timestamp without time zone";

/** F5 §Fields (S5.1d2), in column order. */
const EXPECTED_COLUMNS: Column[] = [
  col("id", "text", false),
  col("created_at", TS, false, "CURRENT_TIMESTAMP", { precision: 3 }),
  col("card_id", "text", false),
  col("set_code", "text", false),
  col("finish", "text", false),
  col("applied_finish", "text", true),
  col("asking_price_cents", "integer", false),
  col("market_price_cents", "integer", true),
  col("kind", "text", false),
  col("confidence", "text", false),
  col("params_version", "text", false),
  col("category", "jsonb", true),
  col("raw_kind", "text", false),
  col("adjusted_kind", "text", true),
  col("disagreed", "boolean", false, "false"),
  col("disagreed_at", TS, true, null, { precision: 3 }),
  col("disagree_reason", "character varying", true, null, { length: 200 }),
];

async function columnsOf(c: pg.Client, table: string): Promise<Column[]> {
  const { rows } = await c.query<Column>(
    `SELECT column_name, data_type, is_nullable, column_default,
            character_maximum_length,
            CASE WHEN data_type LIKE 'timestamp%' THEN datetime_precision END AS datetime_precision
       FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
      ORDER BY ordinal_position`,
    [table],
  );
  return rows;
}

/** The earlier five tables' catalog: columns, constraints, indexes, options, enums. */
async function earlierCatalog(c: pg.Client) {
  const columns: Record<string, unknown[]> = {};
  for (const t of EARLIER_TABLES) {
    columns[t] = (
      await c.query(
        `SELECT column_name, data_type, udt_name, is_nullable, column_default
           FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = $1
          ORDER BY ordinal_position`,
        [t],
      )
    ).rows;
  }
  const constraints = await c.query(
    `SELECT conrelid::regclass::text AS table_name, conname, pg_get_constraintdef(oid) AS def
       FROM pg_constraint
      WHERE conrelid::regclass::text = ANY($1::text[])
      ORDER BY 1, 2`,
    [EARLIER_TABLES],
  );
  const indexes = await c.query(
    `SELECT tablename, indexname, indexdef FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = ANY($1::text[])
      ORDER BY 1, 2`,
    [EARLIER_TABLES],
  );
  const options = await c.query(
    `SELECT relname, reloptions, relrowsecurity FROM pg_class
      WHERE relname = ANY($1::text[]) AND relkind = 'r' ORDER BY 1`,
    [EARLIER_TABLES],
  );
  const enums = await c.query(
    `SELECT t.typname, e.enumlabel FROM pg_enum e
       JOIN pg_type t ON t.oid = e.enumtypid
      ORDER BY t.typname, e.enumsortorder`,
  );
  return {
    columns,
    constraints: constraints.rows,
    indexes: indexes.rows,
    options: options.rows,
    enums: enums.rows,
  };
}

/** A copy of prisma/ with only `keep` migrations (and `edit` applied), and its config. */
function migrationsCopy(
  keep: readonly string[],
  edit?: (dir: string) => void,
): { dir: string; config: string } {
  const dir = mkdtempSync(path.join(tmpdir(), "mox-s51-mig-"));
  for (const name of keep) {
    cpSync(
      path.join(__dirname, "migrations", name),
      path.join(dir, "migrations", name),
      { recursive: true },
    );
  }
  cpSync(
    path.join(__dirname, "migrations", "migration_lock.toml"),
    path.join(dir, "migrations", "migration_lock.toml"),
  );
  edit?.(dir);
  const config = path.join(dir, "prisma.config.mjs");
  // A config with no imports: only the migrations path differs. The URL is
  // the scratch database, checked local by prismaCli.
  writeFileSync(
    config,
    `export default {
  schema: ${JSON.stringify(path.join(__dirname, "schema.prisma"))},
  migrations: { path: ${JSON.stringify(path.join(dir, "migrations"))} },
  datasource: { url: process.env.POSTGRES_URL_NON_POOLING },
};
`,
  );
  return { dir, config };
}

describe.runIf(IN_CI && !server.reachable)(
  "0002_recommendation_log (CI without a database)",
  () => {
    test(CI_UNREACHABLE_TEST, () => {
      expect.fail(
        `local Postgres unreachable in CI (${server.reachable ? "" : server.reason})`,
      );
    });
  },
);

describe.skipIf(!server.reachable)(
  "0002_recommendation_log against an empty local Postgres (T2)",
  () => {
    const serverUrl = server.url!;
    let db: ScratchDatabase;
    let reference: ScratchDatabase;
    let referenceCopy: { dir: string; config: string };
    let firstDeploy: { status: number | null; output: string };
    let client: pg.Client;

    beforeAll(async () => {
      db = await createScratchDatabase(serverUrl, "mox_s51_mig");
      reference = await createScratchDatabase(serverUrl, "mox_s51_ref");
      firstDeploy = prismaCli(["migrate", "deploy"], db.url);
      referenceCopy = migrationsCopy(["0000_baseline", "0001_price_history"]);
      const ref = prismaCli(
        ["migrate", "deploy", "--config", referenceCopy.config],
        reference.url,
      );
      expect(ref.status, ref.output).toBe(0);
      client = new pg.Client({ connectionString: db.url });
      await client.connect();
    });

    afterAll(async () => {
      await client?.end().catch(() => undefined);
      if (db) await dropScratchDatabase(serverUrl, db.name);
      if (reference) await dropScratchDatabase(serverUrl, reference.name);
      if (referenceCopy)
        rmSync(referenceCopy.dir, { recursive: true, force: true });
    });

    test("migrate deploy exits 0 and applies 0000, 0001 then 0002", () => {
      expect(firstDeploy.status, firstDeploy.output).toBe(0);
      const at = (name: string) => firstDeploy.output.indexOf(name);
      expect(at("0000_baseline")).toBeGreaterThanOrEqual(0);
      expect(at("0001_price_history")).toBeGreaterThan(at("0000_baseline"));
      expect(at("0002_recommendation_log")).toBeGreaterThan(
        at("0001_price_history"),
      );
    });

    // S2.9, then S0.4 (T8): the chain now ends with 0004_rls_legacy_tables.
    test("_prisma_migrations holds exactly the five, finished, in started_at order", async () => {
      const { rows } = await client.query(
        `SELECT migration_name, finished_at IS NOT NULL AS finished,
                rolled_back_at IS NOT NULL AS rolled_back
           FROM _prisma_migrations ORDER BY started_at, migration_name`,
      );
      expect(rows).toEqual(
        [
          "0000_baseline",
          "0001_price_history",
          "0002_recommendation_log",
          "0003_reference_rates",
          "0004_rls_legacy_tables",
        ].map((migration_name) => ({
          migration_name,
          finished: true,
          rolled_back: false,
        })),
      );
    });

    test("recommendation_log's columns are exactly F5's 17 (name, type, nullable, default)", async () => {
      expect(await columnsOf(client, "recommendation_log")).toEqual(
        EXPECTED_COLUMNS,
      );
    });

    test("no column names a user, IP, address, session, cookie, agent or email (T3, AC-4)", async () => {
      const names = (await columnsOf(client, "recommendation_log")).map(
        (c) => c.column_name,
      );
      expect(names).toHaveLength(17);
      expect(
        names.filter((n) =>
          /user|ip|addr|session|cookie|agent|email|ua_/i.test(n),
        ),
      ).toEqual([]);
    });

    test("the primary key is recommendation_log_pkey (id); the two indexes and no other; no foreign key", async () => {
      const constraints = await client.query(
        `SELECT conname, contype, pg_get_constraintdef(oid) AS def FROM pg_constraint
          WHERE conrelid = 'recommendation_log'::regclass ORDER BY conname`,
      );
      expect(constraints.rows).toEqual([
        {
          conname: "recommendation_log_pkey",
          contype: "p",
          def: "PRIMARY KEY (id)",
        },
      ]);
      const { rows } = await client.query(
        `SELECT indexname, indexdef FROM pg_indexes
          WHERE tablename = 'recommendation_log' ORDER BY indexname`,
      );
      expect(rows).toEqual([
        {
          indexname: "recommendation_log_created_at_idx",
          indexdef:
            "CREATE INDEX recommendation_log_created_at_idx ON public.recommendation_log USING btree (created_at)",
        },
        {
          indexname: "recommendation_log_kind_params_version_idx",
          indexdef:
            "CREATE INDEX recommendation_log_kind_params_version_idx ON public.recommendation_log USING btree (kind, params_version)",
        },
        {
          indexname: "recommendation_log_pkey",
          indexdef:
            "CREATE UNIQUE INDEX recommendation_log_pkey ON public.recommendation_log USING btree (id)",
        },
      ]);
    });

    test("row level security is on, with no policy", async () => {
      const { rows } = await client.query(
        `SELECT relrowsecurity FROM pg_class WHERE relname = 'recommendation_log'`,
      );
      expect(rows).toEqual([{ relrowsecurity: true }]);
      const policies = await client.query(
        `SELECT policyname FROM pg_policies WHERE tablename = 'recommendation_log'`,
      );
      expect(policies.rows).toEqual([]);
    });

    // S0.4 T8 (S0.4d5): apart from exactly 0004's row level security on
    // V1's two tables.
    test("the five earlier tables' catalog equals a database built from 0000 and 0001 only, apart from 0004's row level security", async () => {
      const after = await earlierCatalog(client);
      const before = await withClient(reference.url, earlierCatalog);
      expect(Object.keys(after.columns)).toHaveLength(5);
      expect(after).toEqual(withV1RowSecurity(before));
    });

    test("a second deploy prints No pending migrations to apply", () => {
      const again = prismaCli(["migrate", "deploy"], db.url);
      expect(again.status, again.output).toBe(0);
      expect(again.output).toMatch(/No pending migrations to apply/i);
    });

    test("drift: migrate diff from the deployed database to schema.prisma exits 0", () => {
      const { status, output } = prismaCli(
        [
          "migrate",
          "diff",
          "--from-config-datasource",
          "--to-schema",
          "prisma/schema.prisma",
          "--exit-code",
        ],
        db.url,
      );
      expect(status, output).toBe(0);
    });

    describe("a failing 0002 is all or nothing (S0.1d25)", () => {
      let failing: ScratchDatabase;
      let copy: { dir: string; config: string };

      beforeAll(async () => {
        failing = await createScratchDatabase(serverUrl, "mox_s51_fail");
        copy = migrationsCopy(
          ["0000_baseline", "0001_price_history", "0002_recommendation_log"],
          (dir) => {
            const file = path.join(
              dir,
              "migrations",
              "0002_recommendation_log",
              "migration.sql",
            );
            const original = readFileSync(file, "utf8");
            const planted = original.replace(
              /\nCOMMIT;\n$/,
              "\nSELECT 1/0;\n\nCOMMIT;\n",
            );
            expect(planted).not.toBe(original);
            writeFileSync(file, planted);
          },
        );
      });

      afterAll(async () => {
        if (failing) await dropScratchDatabase(serverUrl, failing.name);
        if (copy) rmSync(copy.dir, { recursive: true, force: true });
      });

      test("deploy fails and no recommendation_log or index is left behind", async () => {
        const bad = prismaCli(
          ["migrate", "deploy", "--config", copy.config],
          failing.url,
        );
        expect(bad.status, bad.output).not.toBe(0);
        await withClient(failing.url, async (c) => {
          const { rows } = await c.query(
            `SELECT relname FROM pg_class WHERE relname LIKE 'recommendation_log%'`,
          );
          expect(rows).toEqual([]);
          const applied = await c.query(
            `SELECT migration_name, finished_at IS NOT NULL AS finished
               FROM _prisma_migrations ORDER BY started_at`,
          );
          expect(applied.rows).toEqual([
            { migration_name: "0000_baseline", finished: true },
            { migration_name: "0001_price_history", finished: true },
            { migration_name: "0002_recommendation_log", finished: false },
          ]);
        });
      });
    });
  },
);

// PR #28 review S51-TC-3: the production rollout itself (README (c0), (c),
// (d)). A database already at 0001 that holds rows in every earlier table
// gets 0002 alone from an S5.1-era checkout (0000 to 0002; S2.9 T14 moved it
// off the real config, which now also holds 0003): status lists only 0002 as pending,
// deploy applies only 0002, the rows survive untouched, and the history
// table gains exactly one finished row.
describe.skipIf(!server.reachable)(
  "0002 applied incrementally to a populated database at 0001 (T2)",
  () => {
    const serverUrl = server.url!;
    let db: ScratchDatabase;
    let s51: { dir: string; config: string };

    const SEED = [
      `INSERT INTO tracked_cards (id, name, "set", set_name, collector_number, created_at)
         VALUES ('tc1', 'Esper Sentinel', 'mh2', 'Modern Horizons 2', '12', '2026-10-01T00:00:00Z')`,
      `INSERT INTO price_snapshots (id, card_id, "timestamp", usd, usd_foil)
         VALUES ('ps1', 'tc1', '2026-10-02T00:00:00Z', 74.99, 120.5)`,
      `INSERT INTO price_history (scryfall_id, finish, date, price_cents, synced_at)
         VALUES ('f3537373-ef54-4578-9d05-6216420ee349', 'normal', '2026-10-03', 7499, '2026-10-03T17:00:00Z')`,
      `INSERT INTO mtgjson_identifiers (mtgjson_uuid, scryfall_id, side, edhrec_rank, loaded_at)
         VALUES ('11111111-1111-4111-8111-111111111111', 'f3537373-ef54-4578-9d05-6216420ee349', NULL, 42, '2026-10-03T17:00:00Z')`,
      `INSERT INTO price_sync_runs (trigger, status, started_at, finished_at, rows_written)
         VALUES ('cron', 'ok', '2026-10-03T17:00:00Z', '2026-10-03T17:01:00Z', 1)`,
    ];

    /** Every earlier table's rows, as JSON text, in a stable order. */
    const snapshot = () =>
      withClient(db.url, async (c) => {
        const out: Record<string, unknown[]> = {};
        for (const table of EARLIER_TABLES) {
          const { rows } = await c.query(
            `SELECT row_to_json(t)::text AS r FROM "${table}" t ORDER BY 1`,
          );
          out[table] = rows.map((row: { r: string }) => row.r);
        }
        return out;
      });

    let before: Record<string, unknown[]>;
    let status: { status: number | null; output: string };
    let deploy: { status: number | null; output: string };

    beforeAll(async () => {
      db = await migratedScratch(serverUrl, "mox_s51_inc", [
        "0000_baseline",
        "0001_price_history",
      ]);
      await withClient(db.url, async (c) => {
        for (const sql of SEED) await c.query(sql);
      });
      before = await snapshot();
      s51 = migrationsCopy([
        "0000_baseline",
        "0001_price_history",
        "0002_recommendation_log",
      ]);
      status = prismaCli(["migrate", "status", "--config", s51.config], db.url);
      deploy = prismaCli(["migrate", "deploy", "--config", s51.config], db.url);
    });

    afterAll(async () => {
      if (db) await dropScratchDatabase(serverUrl, db.name);
      if (s51) rmSync(s51.dir, { recursive: true, force: true });
    });

    test("(c0) status lists 0002 as the only pending migration", () => {
      const pending = status.output.slice(
        status.output.search(/not yet been applied/i),
      );
      expect(pending, status.output).toMatch(/not yet been applied/i);
      expect(pending).toContain("0002_recommendation_log");
      expect(pending).not.toContain("0000_baseline");
      expect(pending).not.toContain("0001_price_history");
    });

    test("(c) deploy exits 0 and applies 0002 only", () => {
      expect(deploy.status, deploy.output).toBe(0);
      expect(deploy.output).toContain("0002_recommendation_log");
      expect(deploy.output).not.toContain("0000_baseline");
      expect(deploy.output).not.toContain("0001_price_history");
    });

    test("(d) the seeded rows are unchanged, one per earlier table", async () => {
      expect(Object.values(before).map((rows) => rows.length)).toEqual(
        EARLIER_TABLES.map(() => 1),
      );
      expect(await snapshot()).toEqual(before);
    });

    test("(d) _prisma_migrations gains exactly one finished row, 0002", async () => {
      await withClient(db.url, async (c) => {
        const { rows } = await c.query(
          `SELECT migration_name, finished_at IS NOT NULL AS finished
             FROM _prisma_migrations ORDER BY started_at, migration_name`,
        );
        expect(rows).toEqual([
          { migration_name: "0000_baseline", finished: true },
          { migration_name: "0001_price_history", finished: true },
          { migration_name: "0002_recommendation_log", finished: true },
        ]);
      });
    });

    test("(d) recommendation_log exists, empty, with row level security on", async () => {
      await withClient(db.url, async (c) => {
        const { rows } = await c.query(
          `SELECT relrowsecurity FROM pg_class
            WHERE relname = 'recommendation_log' AND relkind = 'r'`,
        );
        expect(rows).toEqual([{ relrowsecurity: true }]);
        const count = await c.query(
          "SELECT count(*)::int AS n FROM recommendation_log",
        );
        expect(count.rows).toEqual([{ n: 0 }]);
      });
    });
  },
);
