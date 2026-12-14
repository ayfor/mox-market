// S0.4 T6 (AC-4; S0.4d4): the row level security guard. A fresh scratch
// database is built with the real config, so every migration directory on
// disk, present or future, is applied; then every ordinary or partitioned
// table in public must have row level security on, and none may force it
// (FORCE would subject the owning role, which the app uses, and lock the app
// out). There is no exclusion list: _prisma_migrations is checked like any
// other table. Critique SEC-1: it also fails on any view (unless
// security_invoker), materialized view, foreign table or SECURITY DEFINER
// function in public, since each reads as its owner and so bypasses RLS.
// Unreachable server: fails when CI=true, skips with a warning otherwise.
import pg from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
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

/** Every public table after 0004, sorted. A new table updates this list. */
const PUBLIC_TABLES = [
  "_prisma_migrations",
  "mtgjson_identifiers",
  "price_history",
  "price_snapshots",
  "price_sync_runs",
  "recommendation_log",
  "reference_rates",
  "tracked_cards",
];

/** The guard's query: ordinary and partitioned tables in public with RLS off. */
async function openTables(c: pg.Client): Promise<string[]> {
  const { rows } = await c.query<{ relname: string }>(
    `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity
      ORDER BY 1`,
  );
  return rows.map((r) => r.relname);
}

/** The guard's failure message, naming the open tables. */
const guardMessage = (open: readonly string[]) =>
  `public tables with row level security off: ${open.join(", ")}`;

/** Throws guardMessage when any table is open; the test's single assertion. */
async function assertNoOpenTables(c: pg.Client): Promise<void> {
  const open = await openTables(c);
  if (open.length > 0) throw new Error(guardMessage(open));
}

/**
 * Critique SEC-1: objects in public that reach table rows without row level
 * applying to the caller. A plain view, a materialized view and a foreign
 * table read as their owner (or hold their own copy), and the owner is not
 * subject to RLS, so through the Data API they would expose rows that RLS
 * hides on the table itself; a SECURITY DEFINER function, exposed as /rpc,
 * does the same. A view created WITH (security_invoker = true) (PostgreSQL
 * 15+) reads as the caller and is allowed. Sorted, each with its kind.
 */
async function bypassObjects(c: pg.Client): Promise<string[]> {
  const { rows } = await c.query<{ label: string }>(
    `SELECT label FROM (
       SELECT c.relname || ' (' || CASE c.relkind
                WHEN 'v' THEN 'view'
                WHEN 'm' THEN 'materialized view'
                ELSE 'foreign table' END || ')' AS label
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('v', 'm', 'f')
          AND NOT (c.relkind = 'v' AND EXISTS (
                SELECT 1 FROM unnest(coalesce(c.reloptions, '{}')) AS o
                 WHERE lower(o) IN ('security_invoker=true', 'security_invoker=on',
                                    'security_invoker=1', 'security_invoker=yes')))
       UNION ALL
       SELECT p.proname || '() (security definer function)'
         FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.prosecdef
     ) found ORDER BY 1`,
  );
  return rows.map((r) => r.label);
}

/** bypassObjects' failure message. */
const bypassMessage = (found: readonly string[]) =>
  `public objects that bypass row level security: ${found.join(", ")}`;

/** The whole guard: no open table, and nothing in public that bypasses RLS. */
async function assertGuard(c: pg.Client): Promise<void> {
  await assertNoOpenTables(c);
  const found = await bypassObjects(c);
  if (found.length > 0) throw new Error(bypassMessage(found));
}

describe.runIf(IN_CI && !server.reachable)(
  "row level security guard (CI without a database)",
  () => {
    test(CI_UNREACHABLE_TEST, () => {
      expect.fail(
        `local Postgres unreachable in CI (${server.reachable ? "" : server.reason})`,
      );
    });
  },
);

describe.skipIf(!server.reachable)(
  "row level security guard: every public table has it on (T6)",
  () => {
    const serverUrl = server.url!;
    let db: ScratchDatabase;
    let client: pg.Client;

    beforeAll(async () => {
      db = await createScratchDatabase(serverUrl, "mox_s04_guard");
      const deployed = prismaCli(["migrate", "deploy"], db.url);
      if (deployed.status !== 0) {
        throw new Error(`migrate deploy failed:\n${deployed.output}`);
      }
      client = new pg.Client({ connectionString: db.url });
      await client.connect();
    });

    afterAll(async () => {
      await client?.end().catch(() => undefined);
      if (db) await dropScratchDatabase(serverUrl, db.name);
    });

    test("no ordinary or partitioned table in public has row level security off", async () => {
      const open = await openTables(client);
      expect(open, guardMessage(open)).toEqual([]);
      await expect(assertNoOpenTables(client)).resolves.toBeUndefined();
    });

    test("nothing in public bypasses row level security: no view (unless security_invoker), materialized view, foreign table or SECURITY DEFINER function (Critique SEC-1)", async () => {
      const found = await bypassObjects(client);
      expect(found, bypassMessage(found)).toEqual([]);
      await expect(assertGuard(client)).resolves.toBeUndefined();
    });

    test("no table in public forces row level security (the owning app role would be locked out)", async () => {
      const { rows } = await client.query(
        `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relforcerowsecurity ORDER BY 1`,
      );
      expect(rows).toEqual([]);
    });

    test("the checked set is every public table, _prisma_migrations included (no exclusion list)", async () => {
      const { rows } = await client.query<{ relname: string }>(
        `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') ORDER BY 1`,
      );
      expect(rows.map((r) => r.relname)).toEqual(PUBLIC_TABLES);
    });

    describe("the guard notices what it must (negative cases, rolled back)", () => {
      const inRolledBack = async (fn: () => Promise<void>) => {
        await client.query("BEGIN");
        try {
          await fn();
        } finally {
          await client.query("ROLLBACK");
        }
      };

      test.each([
        ["CREATE TABLE s04_probe_plain (a int)", "s04_probe_plain"],
        [
          "CREATE TABLE s04_probe_parted (a int) PARTITION BY RANGE (a)",
          "s04_probe_parted",
        ],
      ])("%s → the guard names exactly %s", async (ddl, name) => {
        await inRolledBack(async () => {
          await client.query(ddl);
          expect(await openTables(client)).toEqual([name]);
          await expect(assertNoOpenTables(client)).rejects.toThrow(
            `public tables with row level security off: ${name}`,
          );
          await client.query(`ALTER TABLE ${name} ENABLE ROW LEVEL SECURITY`);
          expect(await openTables(client)).toEqual([]);
        });
        expect(await openTables(client)).toEqual([]);
      });

      test("two open tables are named sorted and comma-separated", async () => {
        await inRolledBack(async () => {
          await client.query("CREATE TABLE s04_probe_b (a int)");
          await client.query("CREATE TABLE s04_probe_a (a int)");
          await expect(assertNoOpenTables(client)).rejects.toThrow(
            "public tables with row level security off: s04_probe_a, s04_probe_b",
          );
        });
      });

      test.each([
        [
          "CREATE VIEW s04_probe_view AS SELECT * FROM tracked_cards",
          "s04_probe_view (view)",
        ],
        [
          "CREATE MATERIALIZED VIEW s04_probe_mv AS SELECT id FROM tracked_cards",
          "s04_probe_mv (materialized view)",
        ],
        [
          "CREATE FUNCTION s04_probe_fn() RETURNS bigint LANGUAGE sql SECURITY DEFINER AS 'SELECT count(*) FROM tracked_cards'",
          "s04_probe_fn() (security definer function)",
        ],
      ])(
        "%s → the guard names %s (Critique SEC-1: it bypasses RLS as its owner)",
        async (ddl, name) => {
          await inRolledBack(async () => {
            await client.query(ddl);
            await expect(assertGuard(client)).rejects.toThrow(name);
          });
        },
      );

      test("a foreign table in public is named (Critique SEC-1)", async () => {
        await inRolledBack(async () => {
          await client.query("CREATE EXTENSION postgres_fdw");
          await client.query(
            "CREATE SERVER s04_probe_srv FOREIGN DATA WRAPPER postgres_fdw",
          );
          await client.query(
            "CREATE FOREIGN TABLE s04_probe_ft (a int) SERVER s04_probe_srv",
          );
          await expect(assertGuard(client)).rejects.toThrow(
            "s04_probe_ft (foreign table)",
          );
        });
      });

      test("a security_invoker view is allowed: it reads as the caller, so RLS applies", async () => {
        await inRolledBack(async () => {
          await client.query(
            "CREATE VIEW s04_probe_invoker WITH (security_invoker = true) AS SELECT * FROM tracked_cards",
          );
          await expect(assertGuard(client)).resolves.toBeUndefined();
        });
      });

      test("turning it off on an existing table (here _prisma_migrations) is caught", async () => {
        await inRolledBack(async () => {
          await client.query(
            `ALTER TABLE "_prisma_migrations" DISABLE ROW LEVEL SECURITY`,
          );
          expect(await openTables(client)).toEqual(["_prisma_migrations"]);
        });
      });
    });
  },
);
