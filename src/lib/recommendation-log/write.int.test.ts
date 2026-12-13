// S5.1 T7 (a), (b), (c) (AC-3, AC-5; S5.1d4, S5.1d5) and T14's integration
// half (#26 holds): fault injection on scratch databases. A missing table, an
// unreachable server and a locked table each answer { rowId: null } within
// the budget and are logged without a host; a locked write is handed to
// detach once and commits once after the lock is released, never re-issued.
// A successful log write leaves the history reader cold, so the next page
// still gets HISTORY_COLD_TIMEOUT_MS.
import type { PrismaClient } from "@/generated/prisma/client";
import { LOG_WRITE_BUDGET_MS } from "@/lib/ops/limits";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import {
  asLogClient,
  logClientFor,
  logRowCount,
  migratedScratch,
} from "../../../tests/helpers/log-db";
import {
  CI_UNREACHABLE_TEST,
  dropScratchDatabase,
  IN_CI,
  probeScratchServer,
  type ScratchDatabase,
} from "../../../tests/helpers/scratch-db";
import { logLine, type LogEvent } from "./log";
import type { LogRow } from "./types";
import { writeLogRow, type LogWriteClient } from "./write";

const server = await probeScratchServer();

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
  adjustedKind: "buy",
  paramsVersion: "d722f7b5",
  category: {
    reservedList: false,
    age: "modern-era",
    popularity: "unranked",
    formatProfile: "casual",
    digital: false,
  },
};

/** A sink that keeps each event's printed line. */
function lines() {
  const printed: string[] = [];
  const sink = (event: LogEvent, error?: unknown) =>
    printed.push(logLine(event, error));
  return { printed, sink };
}

describe.runIf(IN_CI && !server.reachable)(
  "writeLogRow fault injection (CI without a database)",
  () => {
    test(CI_UNREACHABLE_TEST, () => {
      expect.fail("local Postgres unreachable in CI");
    });
  },
);

describe.skipIf(!server.reachable)("writeLogRow fault injection (T7)", () => {
  const serverUrl = server.url!;
  let full: ScratchDatabase;
  let noTable: ScratchDatabase;
  let fullClient: PrismaClient;
  let noTableClient: PrismaClient;

  beforeAll(async () => {
    full = await migratedScratch(serverUrl, "mox_s51_wr");
    noTable = await migratedScratch(serverUrl, "mox_s51_nt", [
      "0000_baseline",
      "0001_price_history",
    ]);
    fullClient = logClientFor(full.url);
    noTableClient = logClientFor(noTable.url);
    // Warm both pools: the budget then measures the write, not a connect.
    await fullClient.$queryRaw`SELECT 1`;
    await noTableClient.$queryRaw`SELECT 1`;
  });

  afterAll(async () => {
    await fullClient?.$disconnect().catch(() => undefined);
    await noTableClient?.$disconnect().catch(() => undefined);
    if (full) await dropScratchDatabase(serverUrl, full.name);
    if (noTable) await dropScratchDatabase(serverUrl, noTable.name);
  });

  test("(a) missing table: { rowId: null }, one write_failed line with 42P01 and no host, within 400 ms", async () => {
    const { printed, sink } = lines();
    const detach = vi.fn();
    const started = performance.now();
    const outcome = await writeLogRow(ROW, {
      client: asLogClient(noTableClient),
      log: sink,
      detach,
      breakerState: { warned: false },
    });
    const waited = performance.now() - started;
    expect(outcome).toEqual({ status: "failed" });
    expect(waited).toBeLessThan(LOG_WRITE_BUDGET_MS + 100);
    expect(printed).toHaveLength(1);
    expect(printed[0]).toMatch(
      /^\[recommendation-log\] write_failed: PrismaClientKnownRequestError \[[^\]]*\b42P01\b[^\]]*\]$/,
    );
    expect(printed[0]).not.toMatch(/localhost|5432|mox_s51/);
    expect(detach).not.toHaveBeenCalled();
  });

  test("(b) unreachable server (127.0.0.1:1): { rowId: null } within 400 ms, logged, no throw", async () => {
    const dead = logClientFor("postgresql://postgres:postgres@127.0.0.1:1/x");
    try {
      const { printed, sink } = lines();
      const collected: Promise<unknown>[] = [];
      const started = performance.now();
      const outcome = await writeLogRow(ROW, {
        client: asLogClient(dead),
        log: sink,
        detach: (task) => collected.push(task),
        breakerState: { warned: false },
      });
      expect(performance.now() - started).toBeLessThan(
        LOG_WRITE_BUDGET_MS + 100,
      );
      expect(["failed", "timeout"]).toContain(outcome.status);
      expect(printed[0]).toMatch(
        /^\[recommendation-log\] (write_failed|write_timeout)/,
      );
      expect(printed.join("\n")).not.toMatch(/127\.0\.0\.1|:1\b/);
      await Promise.all(collected);
    } finally {
      await dead.$disconnect().catch(() => undefined);
    }
  });

  test("(c) a locked table: timeout between 300 and 400 ms, detached once, one row after release, never re-issued", async () => {
    const locker = new pg.Client({ connectionString: full.url });
    await locker.connect();
    const creates = { n: 0 };
    const counting: LogWriteClient = {
      $transaction: (fn) =>
        fullClient.$transaction((tx) =>
          fn({
            $executeRaw: (query, ...values) => tx.$executeRaw(query, ...values),
            recommendationLog: {
              count: (args) => tx.recommendationLog.count(args),
              create: (args) => {
                creates.n++;
                return tx.recommendationLog.create(
                  args as Parameters<
                    PrismaClient["recommendationLog"]["create"]
                  >[0],
                ) as PromiseLike<{ id: string }>;
              },
            },
          }),
        ),
    };
    try {
      const before = await logRowCount(full.url);
      await locker.query("BEGIN");
      await locker.query(
        "LOCK TABLE recommendation_log IN ACCESS EXCLUSIVE MODE",
      );
      const { printed, sink } = lines();
      const collected: Promise<unknown>[] = [];
      const started = performance.now();
      const outcome = await writeLogRow(ROW, {
        client: async () => counting,
        log: sink,
        detach: (task) => collected.push(task),
        breakerState: { warned: false },
      });
      const waited = performance.now() - started;
      expect(outcome).toEqual({ status: "timeout" });
      expect(waited).toBeGreaterThanOrEqual(LOG_WRITE_BUDGET_MS - 5);
      expect(waited).toBeLessThan(LOG_WRITE_BUDGET_MS + 100);
      expect(printed).toEqual(["[recommendation-log] write_timeout"]);
      expect(collected).toHaveLength(1);

      await locker.query("COMMIT");
      await collected[0];
      expect(await logRowCount(full.url)).toBe(before + 1);
      expect(creates.n).toBe(1);
      expect(printed).toEqual(["[recommendation-log] write_timeout"]);
    } finally {
      await locker.query("ROLLBACK").catch(() => undefined);
      await locker.end();
    }
  });
});

describe.skipIf(!server.reachable)(
  "#26 holds: a log write leaves the history reader cold (T14)",
  () => {
    const serverUrl = server.url!;
    let db: ScratchDatabase;
    const saved = process.env.POSTGRES_PRISMA_URL;

    beforeAll(async () => {
      db = await migratedScratch(serverUrl, "mox_s51_warm");
    });

    afterAll(async () => {
      const g = globalThis as {
        prisma?: PrismaClient;
        historyPrisma?: PrismaClient;
        logPrisma?: PrismaClient;
      };
      for (const key of ["prisma", "historyPrisma", "logPrisma"] as const) {
        await g[key]?.$disconnect().catch(() => undefined);
        delete g[key];
      }
      if (saved === undefined) delete process.env.POSTGRES_PRISMA_URL;
      else process.env.POSTGRES_PRISMA_URL = saved;
      vi.resetModules();
      if (db) await dropScratchDatabase(serverUrl, db.name);
    });

    // isWarm() flips only on the reader's own query, so this shows the cold
    // budget survives a write; the guard that the write never uses
    // historyPrisma is default-client.test.ts (PR #28 review S51-TC-2).
    test("a successful write through the default client on a fresh module graph leaves isWarm() false and the cold budget in place", async () => {
      vi.resetModules();
      const g = globalThis as Record<string, unknown>;
      delete g.prisma;
      delete g.historyPrisma;
      delete g.logPrisma;
      process.env.POSTGRES_PRISMA_URL = db.url;
      const { writeLogRow: write } = await import("./write");
      const { prismaHistoryReader } = await import("@/lib/price-history");
      const { readBudgetMs } =
        await import("@/lib/evaluation/load-market-snapshot");
      const { HISTORY_COLD_TIMEOUT_MS, HISTORY_TIMEOUT_MS } =
        await import("@/lib/evaluation/consts");

      const outcome = await write(ROW, {
        budgetMs: 10_000,
        detach: vi.fn(),
        log: vi.fn(),
        breakerState: { warned: false },
      });
      expect(outcome.status).toBe("ok");
      expect(await logRowCount(db.url)).toBe(1);
      expect(prismaHistoryReader.isWarm?.()).toBe(false);
      expect(readBudgetMs(prismaHistoryReader)).toBe(HISTORY_COLD_TIMEOUT_MS);
      expect(HISTORY_TIMEOUT_MS).toBe(500);
      expect(HISTORY_COLD_TIMEOUT_MS).toBe(3_000);
    });
  },
);
