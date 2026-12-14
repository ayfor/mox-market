// S2.9 T14 (Migration; S2.9d6): 0003_reference_rates deployed into local
// Postgres. Runs on scratch databases on the server named by
// POSTGRES_URL_NON_POOLING (localhost only, asserted before any socket),
// dropped afterwards (S0.1d10). Unreachable server: fails when CI=true,
// skips with a warning otherwise.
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
  "recommendation_log",
  "tracked_cards",
];
const UP_TO_0002 = [
  "0000_baseline",
  "0001_price_history",
  "0002_recommendation_log",
];
// S0.4 (T8, S0.4d6): an S2.9-era checkout, so "applies 0003 only" stays true
// now that the real config also holds 0004_rls_legacy_tables.
const UP_TO_0003 = [...UP_TO_0002, "0003_reference_rates"];

/** The earlier tables' catalog: columns, constraints, indexes, options, enums. */
async function earlierCatalog(c: pg.Client) {
  const columns = await c.query(
    `SELECT table_name, column_name, data_type, udt_name, is_nullable, column_default
       FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ANY($1::text[])
      ORDER BY table_name, ordinal_position`,
    [EARLIER_TABLES],
  );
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
    columns: columns.rows,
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
  const dir = mkdtempSync(path.join(tmpdir(), "mox-s29-mig-"));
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
  "0003_reference_rates (CI without a database)",
  () => {
    test(CI_UNREACHABLE_TEST, () => {
      expect.fail(
        `local Postgres unreachable in CI (${server.reachable ? "" : server.reason})`,
      );
    });
  },
);

describe.skipIf(!server.reachable)(
  "0003_reference_rates against an empty local Postgres (T14)",
  () => {
    const serverUrl = server.url!;
    let db: ScratchDatabase;
    let reference: ScratchDatabase;
    let firstDeploy: { status: number | null; output: string };
    let client: pg.Client;

    beforeAll(async () => {
      db = await createScratchDatabase(serverUrl, "mox_s29_mig");
      firstDeploy = prismaCli(["migrate", "deploy"], db.url);
      reference = await migratedScratch(serverUrl, "mox_s29_ref", UP_TO_0002);
      client = new pg.Client({ connectionString: db.url });
      await client.connect();
    });

    afterAll(async () => {
      await client?.end().catch(() => undefined);
      if (db) await dropScratchDatabase(serverUrl, db.name);
      if (reference) await dropScratchDatabase(serverUrl, reference.name);
    });

    test("migrate deploy exits 0 and applies 0000 to 0003 in order", () => {
      expect(firstDeploy.status, firstDeploy.output).toBe(0);
      const at = (name: string) => firstDeploy.output.indexOf(name);
      expect(at("0000_baseline")).toBeGreaterThanOrEqual(0);
      expect(at("0001_price_history")).toBeGreaterThan(at("0000_baseline"));
      expect(at("0002_recommendation_log")).toBeGreaterThan(
        at("0001_price_history"),
      );
      expect(at("0003_reference_rates")).toBeGreaterThan(
        at("0002_recommendation_log"),
      );
    });

    // S0.4 (T8): the chain now ends with 0004_rls_legacy_tables.
    test("_prisma_migrations holds exactly the five, finished, in order", async () => {
      const { rows } = await client.query(
        `SELECT migration_name, finished_at IS NOT NULL AS finished
           FROM _prisma_migrations ORDER BY started_at, migration_name`,
      );
      expect(rows).toEqual(
        [...UP_TO_0003, "0004_rls_legacy_tables"].map((migration_name) => ({
          migration_name,
          finished: true,
        })),
      );
    });

    test("reference_rates' columns are exactly the plan's", async () => {
      const { rows } = await client.query(
        `SELECT column_name, data_type, is_nullable, column_default,
                CASE WHEN data_type LIKE 'timestamp%' THEN datetime_precision END AS precision
           FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'reference_rates'
          ORDER BY ordinal_position`,
      );
      expect(rows).toEqual([
        {
          column_name: "series",
          data_type: "text",
          is_nullable: "NO",
          column_default: null,
          precision: null,
        },
        {
          column_name: "date",
          data_type: "date",
          is_nullable: "NO",
          column_default: null,
          precision: null,
        },
        {
          column_name: "rate_e4",
          data_type: "integer",
          is_nullable: "NO",
          column_default: null,
          precision: null,
        },
        {
          column_name: "source",
          data_type: "text",
          is_nullable: "NO",
          column_default: null,
          precision: null,
        },
        {
          column_name: "fetched_at",
          data_type: "timestamp with time zone",
          is_nullable: "NO",
          column_default: "CURRENT_TIMESTAMP",
          precision: 3,
        },
      ]);
    });

    test("the primary key is reference_rates_pkey (series, date), the CHECK is the cron's bounds, no other constraint or index", async () => {
      const constraints = await client.query(
        `SELECT conname, contype, pg_get_constraintdef(oid) AS def FROM pg_constraint
          WHERE conrelid = 'reference_rates'::regclass ORDER BY conname`,
      );
      expect(constraints.rows).toEqual([
        {
          conname: "reference_rates_pkey",
          contype: "p",
          def: "PRIMARY KEY (series, date)",
        },
        {
          conname: "reference_rates_rate_e4_check",
          contype: "c",
          def: "CHECK (((rate_e4 >= 5000) AND (rate_e4 <= 30000)))",
        },
      ]);
      const { rows } = await client.query(
        `SELECT indexname FROM pg_indexes WHERE tablename = 'reference_rates'`,
      );
      expect(rows).toEqual([{ indexname: "reference_rates_pkey" }]);
    });

    test.each([4999, 30001])("the CHECK rejects rate_e4 %i", async (rate) => {
      await expect(
        client.query(
          `INSERT INTO reference_rates (series, date, rate_e4, source)
             VALUES ('FXUSDCAD', '2026-12-11', $1, 'test')`,
          [rate],
        ),
      ).rejects.toMatchObject({ code: "23514" });
    });

    test("the bounds themselves are accepted (inside a rolled-back transaction)", async () => {
      await client.query("BEGIN");
      try {
        await client.query(
          `INSERT INTO reference_rates (series, date, rate_e4, source)
             VALUES ('FXUSDCAD', '2026-12-10', 5000, 'test'),
                    ('FXUSDCAD', '2026-12-11', 30000, 'test')`,
        );
      } finally {
        await client.query("ROLLBACK");
      }
    });

    test("row level security is on, with no policy", async () => {
      const { rows } = await client.query(
        `SELECT relrowsecurity FROM pg_class WHERE relname = 'reference_rates'`,
      );
      expect(rows).toEqual([{ relrowsecurity: true }]);
      const policies = await client.query(
        `SELECT policyname FROM pg_policies WHERE tablename = 'reference_rates'`,
      );
      expect(policies.rows).toEqual([]);
    });

    // S0.4 T8 (S0.4d5): apart from exactly 0004's row level security on
    // V1's two tables.
    test("the earlier tables' catalog equals a database built from 0000 to 0002, apart from 0004's row level security", async () => {
      const after = await earlierCatalog(client);
      const before = await withClient(reference.url, earlierCatalog);
      expect(after.options).toHaveLength(6);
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

    describe("a failing 0003 is all or nothing (S0.1d25)", () => {
      let failing: ScratchDatabase;
      let copy: { dir: string; config: string };

      beforeAll(async () => {
        failing = await createScratchDatabase(serverUrl, "mox_s29_fail");
        copy = migrationsCopy(UP_TO_0003, (dir) => {
          const file = path.join(
            dir,
            "migrations",
            "0003_reference_rates",
            "migration.sql",
          );
          const original = readFileSync(file, "utf8");
          const planted = original.replace(
            /\nCOMMIT;\n$/,
            "\nSELECT 1/0;\n\nCOMMIT;\n",
          );
          expect(planted).not.toBe(original);
          writeFileSync(file, planted);
        });
      });

      afterAll(async () => {
        if (failing) await dropScratchDatabase(serverUrl, failing.name);
        if (copy) rmSync(copy.dir, { recursive: true, force: true });
      });

      test("deploy fails and no reference_rates is left behind", async () => {
        const bad = prismaCli(
          ["migrate", "deploy", "--config", copy.config],
          failing.url,
        );
        expect(bad.status, bad.output).not.toBe(0);
        await withClient(failing.url, async (c) => {
          const { rows } = await c.query(
            `SELECT relname FROM pg_class WHERE relname LIKE 'reference_rates%'`,
          );
          expect(rows).toEqual([]);
          const applied = await c.query(
            `SELECT migration_name, finished_at IS NOT NULL AS finished
               FROM _prisma_migrations ORDER BY started_at`,
          );
          expect(applied.rows).toEqual([
            { migration_name: "0000_baseline", finished: true },
            { migration_name: "0001_price_history", finished: true },
            { migration_name: "0002_recommendation_log", finished: true },
            { migration_name: "0003_reference_rates", finished: false },
          ]);
        });
      });
    });
  },
);

// README (c0), (c), (d) for 0003: a database at 0002 holding a row in every
// earlier table gets 0003 alone from an S2.9-era checkout (0000 to 0003;
// S0.4 T8 moved it off the real config, which now also holds 0004).
describe.skipIf(!server.reachable)(
  "0003 applied incrementally to a populated database at 0002 (T14)",
  () => {
    const serverUrl = server.url!;
    let db: ScratchDatabase;
    let s29: { dir: string; config: string };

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
      `INSERT INTO recommendation_log (id, created_at, card_id, set_code, finish, asking_price_cents, kind, confidence, params_version, raw_kind)
         VALUES ('rl1', '2026-10-04T00:00:00Z', 'f3537373-ef54-4578-9d05-6216420ee349', 'mh2', 'normal', 7499, 'fair', 'high', 'v1', 'fair')`,
    ];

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
      db = await migratedScratch(serverUrl, "mox_s29_inc", UP_TO_0002);
      await withClient(db.url, async (c) => {
        for (const sql of SEED) await c.query(sql);
      });
      before = await snapshot();
      s29 = migrationsCopy(UP_TO_0003);
      status = prismaCli(["migrate", "status", "--config", s29.config], db.url);
      deploy = prismaCli(["migrate", "deploy", "--config", s29.config], db.url);
    });

    afterAll(async () => {
      if (db) await dropScratchDatabase(serverUrl, db.name);
      if (s29) rmSync(s29.dir, { recursive: true, force: true });
    });

    test("(c0) status lists 0003 as the only pending migration", () => {
      const pending = status.output.slice(
        status.output.search(/not yet been applied/i),
      );
      expect(pending, status.output).toMatch(/not yet been applied/i);
      expect(pending).toContain("0003_reference_rates");
      for (const name of UP_TO_0002) expect(pending).not.toContain(name);
    });

    test("(c) deploy exits 0 and applies 0003 only", () => {
      expect(deploy.status, deploy.output).toBe(0);
      expect(deploy.output).toContain("0003_reference_rates");
      for (const name of UP_TO_0002) expect(deploy.output).not.toContain(name);
      expect(deploy.output).not.toContain("0004_rls_legacy_tables");
    });

    test("(d) the seeded rows are unchanged, one per earlier table", async () => {
      expect(Object.values(before).map((rows) => rows.length)).toEqual(
        EARLIER_TABLES.map(() => 1),
      );
      expect(await snapshot()).toEqual(before);
    });

    test("(d) reference_rates exists, empty, with row level security on", async () => {
      await withClient(db.url, async (c) => {
        const { rows } = await c.query(
          `SELECT relrowsecurity FROM pg_class
            WHERE relname = 'reference_rates' AND relkind = 'r'`,
        );
        expect(rows).toEqual([{ relrowsecurity: true }]);
        const count = await c.query(
          "SELECT count(*)::int AS n FROM reference_rates",
        );
        expect(count.rows).toEqual([{ n: 0 }]);
      });
    });
  },
);
