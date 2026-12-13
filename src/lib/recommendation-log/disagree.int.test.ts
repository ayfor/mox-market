// S5.2 T3 (a) to (c), T4 (a) and (b), T5's integration half, T10 and T11 (a)
// to (c) (AC-1 to AC-4, AC-8; bounded and fail-soft): the disagree chain on
// scratch databases with a logPrisma-shaped client. Rows are inserted with
// S5.1's writeLogRow, so each id is a real cuid2.
import type { PrismaClient } from "@/generated/prisma/client";
import { DISAGREE_WRITE_BUDGET_MS } from "@/lib/ops/limits";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { withClient } from "../../../tests/helpers/local-db";
import {
  asLogClient,
  logClientFor,
  migratedScratch,
} from "../../../tests/helpers/log-db";
import {
  CI_UNREACHABLE_TEST,
  dropScratchDatabase,
  IN_CI,
  probeScratchServer,
  type ScratchDatabase,
} from "../../../tests/helpers/scratch-db";
import {
  disagreeWith,
  type DisagreeClient,
  type DisagreeDeps,
} from "./disagree";
import { createDisagreeBucket, type DisagreeBucket } from "./disagree-bucket";
import { logLine, type LogEvent } from "./log";
import type { LogRow } from "./types";
import { writeLogRow } from "./write";

const server = await probeScratchServer();

const SESSION_A = "3b241101-e2bb-4255-8caf-4136c566a962";
const SESSION_B = "9f1c2a4e-7b3d-4c8e-a1f0-5d6e7f8a9b0c";
const FORGED_ID = "a" + "0".repeat(23);
const ROW: LogRow = {
  cardId: "f3537373-ef54-4578-9d05-6216420ee349",
  setCode: "mh2",
  finish: "normal",
  appliedFinish: "normal",
  askingPriceCents: 7600,
  marketPriceCents: 8000,
  kind: "fair",
  confidence: "high",
  rawKind: "fair",
  adjustedKind: null,
  paramsVersion: "d722f7b5",
  category: {
    reservedList: false,
    age: "modern-era",
    popularity: "unranked",
    formatProfile: "casual",
    digital: false,
  },
};

function lines() {
  const printed: string[] = [];
  const sink = (event: LogEvent, error?: unknown) =>
    printed.push(logLine(event, error));
  return { printed, sink };
}

interface DbRow {
  id: string;
  disagreed: boolean;
  disagreed_at: Date | null;
  disagree_reason: string | null;
  reason_chars: number | null;
  [column: string]: unknown;
}

function readRow(url: string, id: string): Promise<DbRow> {
  return withClient(url, async (c) => {
    const { rows } = await c.query<DbRow>(
      "SELECT *, char_length(disagree_reason) AS reason_chars FROM recommendation_log WHERE id = $1",
      [id],
    );
    return rows[0];
  });
}

/** Seconds between the database's now() and a row's disagreed_at (a UTC timestamp(3), as Prisma writes it). */
const lagSeconds = (url: string, id: string) =>
  withClient(url, async (c) => {
    const { rows } = await c.query<{ lag: string }>(
      "SELECT abs(extract(epoch FROM (now() AT TIME ZONE 'UTC') - disagreed_at)) AS lag FROM recommendation_log WHERE id = $1",
      [id],
    );
    return Number(rows[0].lag);
  });

describe.runIf(IN_CI && !server.reachable)(
  "disagree on a database (CI without a database)",
  () => {
    test(CI_UNREACHABLE_TEST, () => {
      expect.fail("local Postgres unreachable in CI");
    });
  },
);

describe.skipIf(!server.reachable)(
  "disagree on a database (T3 to T5, T10, T11)",
  () => {
    const serverUrl = server.url!;
    let full: ScratchDatabase;
    let breakerDb: ScratchDatabase;
    let noTable: ScratchDatabase;
    let fullClient: PrismaClient;
    let breakerClient: PrismaClient;
    let noTableClient: PrismaClient;

    const as = (client: PrismaClient) => async () =>
      client as unknown as DisagreeClient;

    async function insert(client: PrismaClient): Promise<string> {
      const outcome = await writeLogRow(ROW, {
        client: asLogClient(client),
        budgetMs: 10_000,
        detach: vi.fn(),
        log: vi.fn(),
        breakerState: { warned: false },
      });
      if (outcome.status !== "ok") throw new Error(`insert ${outcome.status}`);
      return outcome.rowId;
    }

    function depsFor(
      client: PrismaClient,
      bucket: DisagreeBucket,
      extra: Partial<DisagreeDeps> = {},
    ): DisagreeDeps {
      return {
        sessionKey: SESSION_A,
        client: as(client),
        bucket,
        missBucket: createDisagreeBucket(),
        budgetMs: 10_000,
        detach: vi.fn(),
        log: vi.fn(),
        breakerState: { warned: false, trippedUntil: 0 },
        ...extra,
      };
    }

    beforeAll(async () => {
      full = await migratedScratch(serverUrl, "mox_s52_dis");
      breakerDb = await migratedScratch(serverUrl, "mox_s52_brk");
      noTable = await migratedScratch(serverUrl, "mox_s52_nt", [
        "0000_baseline",
        "0001_price_history",
      ]);
      fullClient = logClientFor(full.url);
      breakerClient = logClientFor(breakerDb.url);
      noTableClient = logClientFor(noTable.url);
      await fullClient.$queryRaw`SELECT 1`;
      await breakerClient.$queryRaw`SELECT 1`;
      await noTableClient.$queryRaw`SELECT 1`;
    });

    afterAll(async () => {
      for (const c of [fullClient, breakerClient, noTableClient]) {
        await c?.$disconnect().catch(() => undefined);
      }
      for (const db of [full, breakerDb, noTable]) {
        if (db) await dropScratchDatabase(serverUrl, db.name);
      }
    });

    describe("happy path and idempotency (T3, T4)", () => {
      const bucket = createDisagreeBucket();
      let row1: string;

      test("(T3 a) no reason: disagreed, disagreed_at now, reason null, every other column unchanged", async () => {
        row1 = await insert(fullClient);
        const before = await readRow(full.url, row1);
        const result = await disagreeWith(
          { rowId: row1, reason: "" },
          depsFor(fullClient, bucket),
        );
        expect(result).toStrictEqual({ status: "ok" });
        const after = await readRow(full.url, row1);
        expect(after.disagreed).toBe(true);
        expect(after.disagree_reason).toBeNull();
        expect(await lagSeconds(full.url, row1)).toBeLessThan(2);
        const others = Object.keys(before).filter(
          (k) =>
            ![
              "disagreed",
              "disagreed_at",
              "disagree_reason",
              "reason_chars",
            ].includes(k),
        );
        expect(others).toHaveLength(14);
        for (const k of others) expect(after[k], k).toEqual(before[k]);
      });

      test("(T4 a) a repeat with another reason: ok, the first disagreed_at and null reason kept, one token", async () => {
        const first = await readRow(full.url, row1);
        const count = async () =>
          withClient(full.url, async (c) =>
            Number(
              (await c.query("SELECT count(*) AS n FROM recommendation_log"))
                .rows[0].n,
            ),
          );
        const n = await count();
        expect(
          await disagreeWith(
            { rowId: row1, reason: "other" },
            depsFor(fullClient, bucket),
          ),
        ).toEqual({ status: "ok" });
        const again = await readRow(full.url, row1);
        expect(again.disagreed_at!.getTime()).toBe(
          first.disagreed_at!.getTime(),
        );
        expect(again.disagree_reason).toBeNull();
        expect(await count()).toBe(n);
        expect(bucket.spent(SESSION_A)).toBe(1);
      });

      test("(T3 b) AC-2's fixture stores exactly x", async () => {
        const id = await insert(fullClient);
        expect(
          await disagreeWith(
            { rowId: id, reason: "<b>x</b><script>alert(1)</script>" },
            depsFor(fullClient, createDisagreeBucket()),
          ),
        ).toEqual({ status: "ok" });
        expect((await readRow(full.url, id)).disagree_reason).toBe("x");
      });

      test("(T3 c) 201 emoji store 200 characters", async () => {
        const id = await insert(fullClient);
        expect(
          await disagreeWith(
            { rowId: id, reason: "😀".repeat(201) },
            depsFor(fullClient, createDisagreeBucket()),
          ),
        ).toEqual({ status: "ok" });
        expect((await readRow(full.url, id)).reason_chars).toBe(200);
      });

      test("(T4 b) two concurrent disagrees on one row: both ok, one UPDATE wins, one token spent", async () => {
        const id = await insert(fullClient);
        const fresh = createDisagreeBucket();
        const updates: number[] = [];
        const counting: DisagreeClient = {
          recommendationLog: {
            findUnique: (args) => fullClient.recommendationLog.findUnique(args),
          },
          $transaction: (fn) =>
            fullClient.$transaction((tx) =>
              fn({
                $executeRaw: (q, ...v) => tx.$executeRaw(q, ...v),
                recommendationLog: {
                  count: (args) => tx.recommendationLog.count(args),
                  updateMany: async (args) => {
                    const r = await tx.recommendationLog.updateMany(
                      args as Parameters<
                        PrismaClient["recommendationLog"]["updateMany"]
                      >[0],
                    );
                    updates.push(r.count);
                    return r;
                  },
                },
              }),
            ),
        };
        const d = {
          ...depsFor(fullClient, fresh),
          client: async () => counting,
        };
        const results = await Promise.all([
          disagreeWith({ rowId: id, reason: "one" }, d),
          disagreeWith({ rowId: id, reason: "two" }, d),
        ]);
        expect(results).toEqual([{ status: "ok" }, { status: "ok" }]);
        expect(updates.sort()).toEqual([0, 1]);
        expect(fresh.spent(SESSION_A)).toBe(1);
        const after = await readRow(full.url, id);
        expect(after.disagreed).toBe(true);
        expect(["one", "two"]).toContain(after.disagree_reason);
      });

      test("a forged id (valid shape, no row): not_found, warned, no token", async () => {
        const fresh = createDisagreeBucket();
        const { printed, sink } = lines();
        expect(
          await disagreeWith(
            { rowId: FORGED_ID, reason: "x" },
            depsFor(fullClient, fresh, { log: sink }),
          ),
        ).toEqual({ status: "not_found" });
        expect(printed).toEqual(["[recommendation-log] disagree_not_found"]);
        expect(fresh.spent(SESSION_A)).toBe(0);
      });
    });

    test("(T5) six disagrees on one session within an hour: five ok, the sixth rate_limited and untouched; another session unaffected", async () => {
      const bucket = createDisagreeBucket();
      const ids: string[] = [];
      for (let i = 0; i < 7; i++) ids.push(await insert(fullClient));
      const results = [];
      for (const id of ids.slice(0, 6)) {
        results.push(
          await disagreeWith(
            { rowId: id, reason: "r" },
            depsFor(fullClient, bucket),
          ),
        );
      }
      expect(results.map((r) => r.status)).toEqual([
        "ok",
        "ok",
        "ok",
        "ok",
        "ok",
        "rate_limited",
      ]);
      const sixth = await readRow(full.url, ids[5]);
      expect(sixth.disagreed).toBe(false);
      expect(sixth.disagreed_at).toBeNull();
      expect(sixth.disagree_reason).toBeNull();
      expect(
        await disagreeWith(
          { rowId: ids[6], reason: "" },
          depsFor(fullClient, bucket, { sessionKey: SESSION_B }),
        ),
      ).toEqual({ status: "ok" });
    });

    describe("the daily breaker (T10, AC-8)", () => {
      async function backdateDisagrees(n: number, hoursAgo: number) {
        const ids: string[] = [];
        for (let i = 0; i < n; i++) ids.push(await insert(breakerClient));
        await withClient(breakerDb.url, (c) =>
          c.query(
            `UPDATE recommendation_log SET disagreed = true, disagreed_at = (now() AT TIME ZONE 'UTC') - make_interval(hours => $2) WHERE id = ANY($1)`,
            [ids, hoursAgo],
          ),
        );
      }
      const clear = () =>
        withClient(breakerDb.url, (c) =>
          c.query(
            "UPDATE recommendation_log SET disagreed = false, disagreed_at = NULL, disagree_reason = NULL",
          ),
        );

      test("(a) two in the last day at cap 2: ok, the row unchanged, warned once across two calls", async () => {
        await clear();
        await backdateDisagrees(2, 1);
        const { printed, sink } = lines();
        const state = { warned: false, trippedUntil: 0 };
        const ids = [await insert(breakerClient), await insert(breakerClient)];
        for (const id of ids) {
          expect(
            await disagreeWith(
              { rowId: id, reason: "x" },
              depsFor(breakerClient, createDisagreeBucket(), {
                cap: 2,
                log: sink,
                breakerState: state,
              }),
            ),
          ).toEqual({ status: "ok" });
          expect((await readRow(breakerDb.url, id)).disagreed).toBe(false);
        }
        expect(printed).toEqual([
          "[recommendation-log] disagree_breaker_tripped",
        ]);
      });

      test("(b) the two at now − 25 h: the disagree writes", async () => {
        await clear();
        await backdateDisagrees(2, 25);
        const id = await insert(breakerClient);
        expect(
          await disagreeWith(
            { rowId: id, reason: "" },
            depsFor(breakerClient, createDisagreeBucket(), { cap: 2 }),
          ),
        ).toEqual({ status: "ok" });
        expect((await readRow(breakerDb.url, id)).disagreed).toBe(true);
      });

      test("(c) cap 3, one recent, five concurrent on fresh rows: exactly two more (advisory lock 5200001)", async () => {
        await clear();
        await backdateDisagrees(1, 1);
        const ids: string[] = [];
        for (let i = 0; i < 5; i++) ids.push(await insert(breakerClient));
        const results = await Promise.all(
          ids.map((id, i) =>
            disagreeWith(
              { rowId: id, reason: "" },
              depsFor(breakerClient, createDisagreeBucket(), {
                cap: 3,
                sessionKey: `s${i}`,
              }),
            ),
          ),
        );
        expect(results.every((r) => r.status === "ok")).toBe(true);
        const flipped = await withClient(breakerDb.url, async (c) =>
          Number(
            (
              await c.query(
                "SELECT count(*) AS n FROM recommendation_log WHERE id = ANY($1) AND disagreed",
                [ids],
              )
            ).rows[0].n,
          ),
        );
        expect(flipped).toBe(2);
      });
    });

    describe("bounded and fail-soft (T11)", () => {
      test("(a) missing table: not_found within 400 ms, one disagree_failed line with 42P01 and no host, id or reason", async () => {
        const { printed, sink } = lines();
        const started = performance.now();
        const result = await disagreeWith(
          { rowId: FORGED_ID, reason: "secret reason" },
          {
            sessionKey: SESSION_A,
            client: as(noTableClient),
            bucket: createDisagreeBucket(),
            log: sink,
            detach: vi.fn(),
          },
        );
        expect(performance.now() - started).toBeLessThan(
          DISAGREE_WRITE_BUDGET_MS + 100,
        );
        expect(result).toEqual({ status: "not_found" });
        expect(printed).toHaveLength(1);
        expect(printed[0]).toMatch(
          /^\[recommendation-log\] disagree_failed: PrismaClientKnownRequestError \[[^\]]*\b42P01\b[^\]]*\]$/,
        );
        expect(printed[0]).not.toMatch(
          new RegExp(`localhost|5432|mox_s52|${FORGED_ID}|secret`),
        );
      });

      test("(b) unreachable server: an answer within 400 ms, logged, no throw", async () => {
        const dead = logClientFor(
          "postgresql://postgres:postgres@127.0.0.1:1/x",
        );
        try {
          const { printed, sink } = lines();
          const collected: Promise<unknown>[] = [];
          const started = performance.now();
          const result = await disagreeWith(
            { rowId: FORGED_ID, reason: "" },
            {
              sessionKey: SESSION_A,
              client: as(dead),
              bucket: createDisagreeBucket(),
              log: sink,
              detach: (t) => collected.push(t),
            },
          );
          expect(performance.now() - started).toBeLessThan(
            DISAGREE_WRITE_BUDGET_MS + 100,
          );
          expect(["ok", "not_found"]).toContain(result.status);
          expect(printed[0]).toMatch(
            /^\[recommendation-log\] (disagree_failed|disagree_timeout)/,
          );
          expect(printed.join("\n")).not.toMatch(/127\.0\.0\.1|:1\b/);
          await Promise.all(collected);
        } finally {
          await dead.$disconnect().catch(() => undefined);
        }
      });

      test("(c) a locked table: ok between 300 and 400 ms, disagree_timeout, detached once, one UPDATE after release", async () => {
        const id = await insert(fullClient);
        const locker = new pg.Client({ connectionString: full.url });
        await locker.connect();
        const updates = { n: 0 };
        const counting: DisagreeClient = {
          recommendationLog: {
            findUnique: (args) => fullClient.recommendationLog.findUnique(args),
          },
          $transaction: (fn) =>
            fullClient.$transaction((tx) =>
              fn({
                $executeRaw: (q, ...v) => tx.$executeRaw(q, ...v),
                recommendationLog: {
                  count: (args) => tx.recommendationLog.count(args),
                  updateMany: (args) => {
                    updates.n++;
                    return tx.recommendationLog.updateMany(
                      args as Parameters<
                        PrismaClient["recommendationLog"]["updateMany"]
                      >[0],
                    );
                  },
                },
              }),
            ),
        };
        try {
          await locker.query("BEGIN");
          await locker.query(
            "LOCK TABLE recommendation_log IN ACCESS EXCLUSIVE MODE",
          );
          const { printed, sink } = lines();
          const collected: Promise<unknown>[] = [];
          const started = performance.now();
          const result = await disagreeWith(
            { rowId: id, reason: "" },
            {
              sessionKey: SESSION_A,
              client: async () => counting,
              bucket: createDisagreeBucket(),
              log: sink,
              detach: (t) => collected.push(t),
            },
          );
          const waited = performance.now() - started;
          expect(result).toEqual({ status: "ok" });
          expect(waited).toBeGreaterThanOrEqual(DISAGREE_WRITE_BUDGET_MS - 5);
          expect(waited).toBeLessThan(DISAGREE_WRITE_BUDGET_MS + 100);
          expect(printed).toEqual(["[recommendation-log] disagree_timeout"]);
          expect(collected).toHaveLength(1);
          await locker.query("COMMIT");
          await collected[0];
          expect((await readRow(full.url, id)).disagreed).toBe(true);
          expect(updates.n).toBe(1);
          expect(printed).toEqual(["[recommendation-log] disagree_timeout"]);
        } finally {
          await locker.query("ROLLBACK").catch(() => undefined);
          await locker.end();
        }
      });
    });
  },
);
