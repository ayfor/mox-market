// S0.4 T2 to T5 (AC-1, AC-2, AC-3, AC-5, AC-6; S0.4d1, S0.4d3):
// 0004_rls_legacy_tables deployed into local Postgres as a login role that
// owns its database and is neither a superuser nor BYPASSRLS, so the owner
// side of every proof holds for the role Supabase's postgres stands in for.
// 0004 alters _prisma_migrations while prisma migrate deploy is recording it;
// these tests prove that applies, does not hang (lock_timeout and
// statement_timeout in every URL, and prismaCli's 50 s spawn timeout), and is
// idempotent. Scratch databases and roles live on the server named by
// POSTGRES_URL_NON_POOLING (localhost only) and are dropped afterwards.
// Unreachable server: fails when CI=true, skips with a warning otherwise.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { withClient } from "../tests/helpers/local-db";
import { ALL_MIGRATIONS } from "../tests/helpers/log-db";
import {
  migrationsCopy,
  ownerScratch,
  roleName,
  type OwnerScratch,
} from "../tests/helpers/owner-db";
import {
  CI_UNREACHABLE_TEST,
  IN_CI,
  prismaCli,
  probeScratchServer,
} from "../tests/helpers/scratch-db";

const server = await probeScratchServer();

const THREE = ["_prisma_migrations", "price_snapshots", "tracked_cards"];
const MIGRATION = "0004_rls_legacy_tables";
const UP_TO_0003 = [
  "0000_baseline",
  "0001_price_history",
  "0002_recommendation_log",
  "0003_reference_rates",
];
const FIVE = [...UP_TO_0003, MIGRATION];
const SPAWN_TIMEOUT_MS = 50_000;

const SEED = [
  `INSERT INTO tracked_cards (id, name, "set", set_name, collector_number, created_at)
     VALUES ('tc1', 'Esper Sentinel', 'mh2', 'Modern Horizons 2', '12', '2026-10-01T00:00:00Z')`,
  `INSERT INTO price_snapshots (id, card_id, "timestamp", usd, usd_foil)
     VALUES ('ps1', 'tc1', '2026-10-02T00:00:00Z', 74.99, 120.5)`,
];

type Cli = { status: number | null; output: string; ms: number };

/** prismaCli, timed; a null status means the spawn timeout killed it (a hang). */
function timedCli(args: readonly string[], url: string): Cli {
  const started = Date.now();
  const result = prismaCli(args, url);
  return { ...result, ms: Date.now() - started };
}

/** relrowsecurity and relforcerowsecurity for the three, by name. */
async function rowSecurity(c: pg.Client) {
  const { rows } = await c.query(
    `SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class
      WHERE relnamespace = 'public'::regnamespace AND relname = ANY($1::text[])
      ORDER BY relname`,
    [THREE],
  );
  return rows;
}

const allOn = THREE.map((relname) => ({
  relname,
  relrowsecurity: true,
  relforcerowsecurity: false,
}));
const allOff = THREE.map((relname) => ({
  relname,
  relrowsecurity: false,
  relforcerowsecurity: false,
}));

async function migrationRows(url: string) {
  return withClient(url, async (c) => {
    const { rows } = await c.query(
      `SELECT migration_name, finished_at IS NOT NULL AS finished,
              rolled_back_at IS NOT NULL AS rolled_back
         FROM _prisma_migrations ORDER BY started_at, migration_name`,
    );
    return rows;
  });
}

/** Every seeded row of V1's two tables as JSON text. */
const v1Rows = (url: string) =>
  withClient(url, async (c) => {
    const out: Record<string, string[]> = {};
    for (const table of ["tracked_cards", "price_snapshots"]) {
      const { rows } = await c.query(
        `SELECT row_to_json(t)::text AS r FROM "${table}" t ORDER BY 1`,
      );
      out[table] = rows.map((row: { r: string }) => row.r);
    }
    return out;
  });

/** The "not yet applied" tail of migrate status output. */
const pendingOf = (output: string) =>
  output.slice(Math.max(0, output.search(/not yet been applied/i)));

describe.runIf(IN_CI && !server.reachable)(
  "0004_rls_legacy_tables (CI without a database)",
  () => {
    test(CI_UNREACHABLE_TEST, () => {
      expect.fail(
        `local Postgres unreachable in CI (${server.reachable ? "" : server.reason})`,
      );
    });
  },
);

describe.skipIf(!server.reachable)(
  "0004_rls_legacy_tables on an empty database, as a non-superuser owner (T2)",
  () => {
    const serverUrl = server.url!;
    let db: OwnerScratch;
    let first: Cli;
    let second: Cli;

    beforeAll(async () => {
      db = await ownerScratch(serverUrl, "mox_s04_fresh", []);
      first = timedCli(["migrate", "deploy"], db.url);
      second = timedCli(["migrate", "deploy"], db.url);
    });

    afterAll(async () => {
      await db?.drop();
    });

    test("migrate deploy (real config) exits 0 inside the spawn timeout and names the five in order", () => {
      expect(first.status, first.output).toBe(0);
      expect(first.ms).toBeLessThan(SPAWN_TIMEOUT_MS);
      const at = FIVE.map((name) => first.output.indexOf(name));
      expect(at[0]).toBeGreaterThanOrEqual(0);
      for (let i = 1; i < at.length; i++) {
        expect(at[i], FIVE[i]).toBeGreaterThan(at[i - 1]);
      }
      expect(first.output).toMatch(
        /All migrations have been successfully applied/,
      );
    });

    test("_prisma_migrations holds exactly the five, finished, not rolled back, read as the owner", async () => {
      expect(await migrationRows(db.url)).toEqual(
        FIVE.map((migration_name) => ({
          migration_name,
          finished: true,
          rolled_back: false,
        })),
      );
    });

    test("a second deploy exits 0: No pending migrations to apply", () => {
      expect(second.status, second.output).toBe(0);
      expect(second.ms).toBeLessThan(SPAWN_TIMEOUT_MS);
      expect(second.output).toMatch(/No pending migrations to apply/i);
    });

    test("migrate status: Database schema is up to date!", () => {
      const status = timedCli(["migrate", "status"], db.url);
      expect(status.status, status.output).toBe(0);
      expect(status.output).toMatch(/Database schema is up to date!/);
    });

    test("migrate diff against schema.prisma: No difference detected (Prisma does not model RLS)", () => {
      const diff = timedCli(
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
      expect(diff.status, diff.output).toBe(0);
      expect(diff.output).toMatch(/No difference detected/);
    });

    test("migrate dev (stdin closed) replays the five into a shadow database: Already in sync", () => {
      const dev = timedCli(["migrate", "dev"], db.url);
      expect(dev.status, dev.output).toBe(0);
      expect(dev.ms).toBeLessThan(SPAWN_TIMEOUT_MS);
      expect(dev.output).toMatch(/Already in sync/);
    });

    test("migrate resolve --applied 0004 refuses: already recorded as applied", () => {
      const resolve = timedCli(
        ["migrate", "resolve", "--applied", MIGRATION],
        db.url,
      );
      expect(resolve.status, resolve.output).not.toBe(0);
      expect(resolve.status).not.toBeNull();
      expect(resolve.output).toMatch(/already recorded as applied/);
    });

    test("row level security is on and not forced on the three, with no policy", async () => {
      await withClient(db.url, async (c) => {
        expect(await rowSecurity(c)).toEqual(allOn);
        const policies = await c.query(
          `SELECT tablename FROM pg_policies WHERE tablename = ANY($1::text[])`,
          [THREE],
        );
        expect(policies.rows).toEqual([]);
      });
    });
  },
);

describe.skipIf(!server.reachable)(
  "0004 applied to a seeded database at 0003, as the owner (T3, T5)",
  () => {
    const serverUrl = server.url!;
    let db: OwnerScratch;
    let before: Record<string, string[]>;
    let status: Cli;
    let deploy: Cli;

    beforeAll(async () => {
      db = await ownerScratch(serverUrl, "mox_s04_at3", UP_TO_0003);
      await withClient(db.url, async (c) => {
        for (const sql of SEED) await c.query(sql);
      });
      before = await v1Rows(db.url);
      status = timedCli(["migrate", "status"], db.url);
      deploy = timedCli(["migrate", "deploy"], db.url);
    });

    afterAll(async () => {
      await db?.drop();
    });

    test("(c0) status names 0004 as the only migration not yet applied", () => {
      const pending = pendingOf(status.output);
      expect(pending, status.output).toMatch(/not yet been applied/i);
      expect(pending).toContain(MIGRATION);
      for (const name of UP_TO_0003) expect(pending).not.toContain(name);
    });

    test("(c) deploy exits 0 inside the spawn timeout and applies 0004 only", () => {
      expect(deploy.status, deploy.output).toBe(0);
      expect(deploy.ms).toBeLessThan(SPAWN_TIMEOUT_MS);
      expect(deploy.output).toContain(MIGRATION);
      for (const name of UP_TO_0003) expect(deploy.output).not.toContain(name);
    });

    test("(d) the seeded rows read back unchanged as the owner", async () => {
      expect(before.tracked_cards).toHaveLength(1);
      expect(before.price_snapshots).toHaveLength(1);
      expect(await v1Rows(db.url)).toEqual(before);
    });

    test("(d) _prisma_migrations gains exactly one finished row, 0004", async () => {
      expect(await migrationRows(db.url)).toEqual(
        FIVE.map((migration_name) => ({
          migration_name,
          finished: true,
          rolled_back: false,
        })),
      );
    });

    test("a second deploy prints No pending migrations to apply", () => {
      const again = timedCli(["migrate", "deploy"], db.url);
      expect(again.status, again.output).toBe(0);
      expect(again.output).toMatch(/No pending migrations to apply/i);
    });

    // T5 (AC-3): Supabase's anon and authenticated stand-in. RLS with no
    // policy hides every row from it and refuses its inserts; its updates
    // and deletes match nothing rather than raising. Those four are the only
    // statements the Data API (PostgREST) issues. Critique SEC-2: RLS does
    // not cover TRUNCATE, so under Supabase's default GRANT ALL the role can
    // still empty the tables by direct SQL; the optional REVOKE removes that.
    test("a granted role without BYPASSRLS can neither read nor write the three through the Data API's statements; TRUNCATE is not covered by RLS (T5)", async () => {
      const probe = roleName("anon");
      await withClient(db.adminUrl, async (c) => {
        await c.query(`CREATE ROLE "${probe}" NOLOGIN NOBYPASSRLS`);
        try {
          await c.query(
            `GRANT ALL ON "_prisma_migrations", "price_snapshots", "tracked_cards" TO "${probe}"`,
          );
          await c.query("BEGIN");
          try {
            await c.query(`SET LOCAL ROLE "${probe}"`);
            for (const table of THREE) {
              const read = await c.query(
                `SELECT count(*)::int AS n FROM "${table}"`,
              );
              expect(read.rows, table).toEqual([{ n: 0 }]);
            }
            for (const write of [
              `INSERT INTO tracked_cards (id, name, "set", set_name, collector_number)
                 VALUES ('tc2', 'Probe', 'mh2', 'Modern Horizons 2', '13')`,
              `INSERT INTO price_snapshots (id, card_id, usd) VALUES ('ps2', 'tc1', 1)`,
              `INSERT INTO _prisma_migrations (id, checksum, migration_name)
                 VALUES ('x', 'x', 'x')`,
            ]) {
              await c.query("SAVEPOINT w");
              await expect(c.query(write), write).rejects.toMatchObject({
                code: "42501",
              });
              await c.query("ROLLBACK TO SAVEPOINT w");
            }
            for (const [table, set] of [
              ["tracked_cards", `name = 'Probe'`],
              ["price_snapshots", "usd = 1"],
              ["_prisma_migrations", "checksum = 'x'"],
            ]) {
              const updated = await c.query(`UPDATE "${table}" SET ${set}`);
              expect(updated.rowCount, `UPDATE ${table}`).toBe(0);
              const deleted = await c.query(`DELETE FROM "${table}"`);
              expect(deleted.rowCount, `DELETE ${table}`).toBe(0);
            }
            // Critique SEC-2: TRUNCATE succeeds under GRANT ALL despite RLS.
            await c.query(
              `TRUNCATE "tracked_cards", "price_snapshots", "_prisma_migrations"`,
            );
            await c.query("RESET ROLE");
            const emptied = await c.query(
              `SELECT (SELECT count(*)::int FROM tracked_cards) AS cards,
                      (SELECT count(*)::int FROM price_snapshots) AS snapshots,
                      (SELECT count(*)::int FROM _prisma_migrations) AS migrations`,
            );
            expect(emptied.rows).toEqual([
              { cards: 0, snapshots: 0, migrations: 0 },
            ]);
          } finally {
            await c.query("ROLLBACK");
          }
        } finally {
          await c.query(`DROP OWNED BY "${probe}"`);
          await c.query(`DROP ROLE "${probe}"`);
        }
      });

      // The owner (not a superuser, not BYPASSRLS) still sees and keeps everything.
      expect(await v1Rows(db.url)).toEqual(before);
      await withClient(db.url, async (c) => {
        const { rows } = await c.query(
          `SELECT (SELECT count(*)::int FROM tracked_cards) AS cards,
                  (SELECT count(*)::int FROM price_snapshots) AS snapshots,
                  (SELECT count(*)::int FROM _prisma_migrations) AS migrations`,
        );
        expect(rows).toEqual([{ cards: 1, snapshots: 1, migrations: 5 }]);
        await c.query("BEGIN");
        try {
          await c.query(
            `INSERT INTO tracked_cards (id, name, "set", set_name, collector_number)
               VALUES ('tc2', 'Owner', 'mh2', 'Modern Horizons 2', '13')`,
          );
          await c.query(
            `INSERT INTO price_snapshots (id, card_id, usd) VALUES ('ps2', 'tc2', 1)`,
          );
          await c.query(
            `INSERT INTO _prisma_migrations (id, checksum, migration_name)
               VALUES ('x', 'x', 'x')`,
          );
          for (const [table, set] of [
            ["tracked_cards", `name = 'Owner'`],
            ["price_snapshots", "usd = 2"],
            ["_prisma_migrations", "checksum = 'y'"],
          ]) {
            const updated = await c.query(`UPDATE "${table}" SET ${set}`);
            expect(updated.rowCount, `UPDATE ${table}`).toBeGreaterThan(0);
          }
          expect((await c.query(`DELETE FROM price_snapshots`)).rowCount).toBe(
            2,
          );
          expect((await c.query(`DELETE FROM tracked_cards`)).rowCount).toBe(2);
          expect(
            (await c.query(`DELETE FROM _prisma_migrations WHERE id = 'x'`))
              .rowCount,
          ).toBe(1);
        } finally {
          await c.query("ROLLBACK");
        }
      });
      expect(await v1Rows(db.url)).toEqual(before);
    });
  },
);

// S0.4 T4b (Critique MIG-1; S0.4d2 as revised): a lock wait during the
// production apply. The URL here carries no lock_timeout (production's apply
// command has none) and only a statement_timeout longer than the migration's
// own lock timeout, so the bound comes from 0004 itself. Another session holds
// a read on _prisma_migrations, the worst case: the first two ALTERs succeed
// and the third waits. 0004's SET LOCAL lock_timeout must end the wait inside
// Prisma's live session, leave no backend waiting or holding Prisma's advisory
// lock, and leave the README's resolve --rolled-back step working while the
// blocker is still open.
const PRISMA_ADVISORY_LOCK = 72707369;
const MIGRATION_LOCK_TIMEOUT_MS = 10_000;

describe.skipIf(!server.reachable)(
  "a lock wait during 0004 fails fast, leaves nothing behind, and recovers as the README says (T4b)",
  () => {
    const serverUrl = server.url!;
    let db: OwnerScratch;
    let blocker: pg.Client | undefined;

    beforeAll(async () => {
      db = await ownerScratch(serverUrl, "mox_s04_lock", UP_TO_0003);
    });

    afterAll(async () => {
      await blocker?.query("ROLLBACK").catch(() => undefined);
      await blocker?.end().catch(() => undefined);
      await db?.drop();
    });

    test(
      "deploy fails on the migration's lock timeout, no orphan backend, resolve works with the blocker still open, then deploy turns the three on",
      { timeout: 120_000 },
      async () => {
        const noLockTimeout = new URL(db.url);
        noLockTimeout.searchParams.set("options", "-c statement_timeout=40000");

        blocker = new pg.Client({ connectionString: db.adminUrl });
        await blocker.connect();
        await blocker.query("BEGIN");
        await blocker.query(`SELECT count(*) FROM "_prisma_migrations"`);

        const bad = timedCli(["migrate", "deploy"], noLockTimeout.toString());
        expect(bad.status, bad.output).not.toBeNull();
        expect(bad.status, bad.output).not.toBe(0);
        expect(bad.ms).toBeGreaterThanOrEqual(MIGRATION_LOCK_TIMEOUT_MS - 500);
        expect(bad.ms).toBeLessThan(MIGRATION_LOCK_TIMEOUT_MS + 10_000);
        // Prisma 7.5 reports the follow-up error, not the lock timeout itself
        // (the README says so); the elapsed time above pins the cause.
        expect(bad.output).toMatch(
          /lock timeout|current transaction is aborted/i,
        );

        // Nothing is left waiting or holding Prisma's advisory lock, and the
        // first two tables are not left locked.
        await withClient(db.adminUrl, async (c) => {
          const waiting = await c.query(
            `SELECT pid FROM pg_stat_activity
              WHERE datname = current_database() AND pid <> pg_backend_pid()
                AND query ILIKE '%ENABLE ROW LEVEL SECURITY%'`,
          );
          expect(waiting.rows).toEqual([]);
          const advisory = await c.query(
            `SELECT pid FROM pg_locks WHERE locktype = 'advisory' AND objid = $1`,
            [PRISMA_ADVISORY_LOCK],
          );
          expect(advisory.rows).toEqual([]);
        });
        await withClient(db.url, async (c) => {
          const { rows } = await c.query(
            `SELECT (SELECT count(*)::int FROM tracked_cards) AS cards,
                    (SELECT count(*)::int FROM price_snapshots) AS snapshots`,
          );
          expect(rows).toEqual([{ cards: 0, snapshots: 0 }]);
          expect(await rowSecurity(c)).toEqual(allOff);
        });
        expect(await migrationRows(db.url)).toEqual([
          ...UP_TO_0003.map((migration_name) => ({
            migration_name,
            finished: true,
            rolled_back: false,
          })),
          { migration_name: MIGRATION, finished: false, rolled_back: false },
        ]);

        const resolved = timedCli(
          ["migrate", "resolve", "--rolled-back", MIGRATION],
          db.url,
        );
        expect(resolved.status, resolved.output).toBe(0);

        await blocker.query("ROLLBACK");
        await blocker.end();
        blocker = undefined;

        const fixed = timedCli(["migrate", "deploy"], db.url);
        expect(fixed.status, fixed.output).toBe(0);
        expect(fixed.output).toContain(MIGRATION);
        await withClient(db.url, async (c) => {
          expect(await rowSecurity(c)).toEqual(allOn);
        });
      },
    );
  },
);

describe.skipIf(!server.reachable)(
  "a failing 0004 changes nothing and recovers as the README says (T4)",
  () => {
    const serverUrl = server.url!;
    let db: OwnerScratch;
    let copy: { dir: string; config: string };

    beforeAll(async () => {
      db = await ownerScratch(serverUrl, "mox_s04_fail", UP_TO_0003);
      copy = migrationsCopy(ALL_MIGRATIONS, (dir) => {
        const file = path.join(dir, "migrations", MIGRATION, "migration.sql");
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
      await db?.drop();
      if (copy) rmSync(copy.dir, { recursive: true, force: true });
    });

    test("deploy fails, the three stay off, 0004 is unfinished, P3009 on retry; resolve --rolled-back then deploy turns them on", async () => {
      const bad = timedCli(
        ["migrate", "deploy", "--config", copy.config],
        db.url,
      );
      expect(bad.status, bad.output).not.toBe(0);
      expect(bad.status).not.toBeNull();
      await withClient(db.url, async (c) => {
        expect(await rowSecurity(c)).toEqual(allOff);
      });
      expect(await migrationRows(db.url)).toEqual([
        ...UP_TO_0003.map((migration_name) => ({
          migration_name,
          finished: true,
          rolled_back: false,
        })),
        { migration_name: MIGRATION, finished: false, rolled_back: false },
      ]);

      const again = timedCli(
        ["migrate", "deploy", "--config", copy.config],
        db.url,
      );
      expect(again.status).not.toBe(0);
      expect(again.output).toMatch(/P3009/);

      const resolved = timedCli(
        ["migrate", "resolve", "--rolled-back", MIGRATION],
        db.url,
      );
      expect(resolved.status, resolved.output).toBe(0);
      const fixed = timedCli(["migrate", "deploy"], db.url);
      expect(fixed.status, fixed.output).toBe(0);
      expect(fixed.output).toContain(MIGRATION);
      await withClient(db.url, async (c) => {
        expect(await rowSecurity(c)).toEqual(allOn);
      });
    });
  },
);
