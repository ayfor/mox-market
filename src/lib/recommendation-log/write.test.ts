// S5.1 T7 (d), (e), (f) (AC-3, AC-5; S5.1d5): writeLogRow with fake
// clients. A slow insert never holds the caller past the budget, its chain
// is handed to detach once and still commits; detach defaults to after()
// from next/server; a detached rejection is logged, never thrown. The log
// lines name the event, the error and its codes, never a host.
import { LOG_DAILY_CAP, LOG_WRITE_BUDGET_MS } from "@/lib/ops/limits";
import { afterEach, describe, expect, test, vi } from "vitest";
import { logLine } from "./log";
import type { LogRow } from "./types";
import { writeLogRow, type LogWriteClient, type LogWriteTx } from "./write";

const after = vi.hoisted(() => vi.fn());
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after,
}));

afterEach(() => {
  after.mockReset();
  vi.useRealTimers();
});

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

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A fake client: count answers `count`; create answers after `insertMs` or rejects. */
function fakeClient({
  count = 0,
  insertMs = 0,
  insertError,
  countError,
}: {
  count?: number;
  insertMs?: number;
  insertError?: unknown;
  countError?: unknown;
} = {}) {
  const rows: LogRow[] = [];
  const counts: unknown[] = [];
  const steps: string[] = [];
  const tx: LogWriteTx = {
    $executeRaw: async (query) => {
      steps.push(query.join("?"));
      return 1;
    },
    recommendationLog: {
      count: async (args) => {
        steps.push("count");
        counts.push(args);
        if (countError !== undefined) throw countError;
        return count;
      },
      create: async ({ data }) => {
        steps.push("create");
        await delay(insertMs);
        if (insertError !== undefined) throw insertError;
        rows.push(data);
        return { id: `row${rows.length}`.padEnd(24, "x") };
      },
    },
  };
  const client: LogWriteClient = {
    $transaction: async (fn) => {
      steps.push("begin");
      const result = await fn(tx);
      steps.push("commit");
      return result;
    },
  };
  return { getter: async () => client, rows, counts, steps };
}

const fresh = () => ({ warned: false });

describe("writeLogRow (T7 d, e, f)", () => {
  test("an insert inside the budget answers ok with the row id", async () => {
    const { getter, rows } = fakeClient();
    const outcome = await writeLogRow(ROW, {
      client: getter,
      detach: vi.fn(),
      log: vi.fn(),
      breakerState: fresh(),
    });
    expect(outcome).toEqual({ status: "ok", rowId: "row1".padEnd(24, "x") });
    expect(rows).toEqual([ROW]);
  });

  test("the lock, the count and the insert run in that order in one transaction (S51-UNHAPPY-2)", async () => {
    const { getter, steps } = fakeClient();
    await writeLogRow(ROW, {
      client: getter,
      detach: vi.fn(),
      log: vi.fn(),
      breakerState: fresh(),
    });
    expect(steps).toEqual([
      "begin",
      "SELECT pg_advisory_xact_lock(5100001)",
      "count",
      "create",
      "commit",
    ]);
  });

  test("the breaker counts since now − 24 h from the clock passed in", async () => {
    const { getter, counts } = fakeClient();
    await writeLogRow(ROW, {
      client: getter,
      now: () => new Date("2026-10-10T12:00:00Z"),
      detach: vi.fn(),
      log: vi.fn(),
      breakerState: fresh(),
    });
    expect(counts).toEqual([
      { where: { createdAt: { gte: new Date("2026-10-09T12:00:00Z") } } },
    ]);
  });

  test("(d) AC-5's pinned case: an insert answering after 500 ms returns null at the budget; the collected task commits one row", async () => {
    const { getter, rows } = fakeClient({ insertMs: 500 });
    const collected: Promise<unknown>[] = [];
    const log = vi.fn();
    const started = performance.now();
    const outcome = await writeLogRow(ROW, {
      client: getter,
      detach: (task) => collected.push(task),
      log,
      breakerState: fresh(),
    });
    const waited = performance.now() - started;
    expect(outcome).toEqual({ status: "timeout" });
    expect(waited).toBeGreaterThanOrEqual(LOG_WRITE_BUDGET_MS - 5);
    expect(waited).toBeLessThan(LOG_WRITE_BUDGET_MS + 100);
    expect(log.mock.calls).toEqual([["write_timeout"]]);
    expect(collected).toHaveLength(1);
    expect(rows).toEqual([]);
    await collected[0];
    expect(rows).toEqual([ROW]);
  });

  test("(e) detach defaults to after() from next/server", async () => {
    const { getter } = fakeClient({ insertMs: 50 });
    const outcome = await writeLogRow(ROW, {
      client: getter,
      budgetMs: 5,
      log: vi.fn(),
      breakerState: fresh(),
    });
    expect(outcome).toEqual({ status: "timeout" });
    expect(after).toHaveBeenCalledOnce();
    expect(after.mock.calls[0][0]).toBeInstanceOf(Promise);
    await after.mock.calls[0][0];
  });

  test("(e) after() throwing outside a request scope is logged, never thrown", async () => {
    after.mockImplementation(() => {
      throw new Error("`after` was called outside a request scope");
    });
    const { getter } = fakeClient({ insertMs: 30 });
    const log = vi.fn();
    await expect(
      writeLogRow(ROW, {
        client: getter,
        budgetMs: 5,
        log,
        breakerState: fresh(),
      }),
    ).resolves.toEqual({ status: "timeout" });
    expect(log.mock.calls.map(([event]) => event)).toEqual([
      "write_timeout",
      "detached_failed",
    ]);
    await delay(40);
  });

  test("(f) a detached task that rejects logs detached_failed and never throws", async () => {
    const failure = Object.assign(new Error("gone"), { code: "P2021" });
    const { getter } = fakeClient({ insertMs: 30, insertError: failure });
    const collected: Promise<unknown>[] = [];
    const log = vi.fn();
    await writeLogRow(ROW, {
      client: getter,
      budgetMs: 5,
      detach: (task) => collected.push(task),
      log,
      breakerState: fresh(),
    });
    await expect(collected[0]).resolves.toBeUndefined();
    expect(log.mock.calls).toEqual([
      ["write_timeout"],
      ["detached_failed", failure],
    ]);
  });

  test("a failing insert inside the budget answers failed and logs write_failed", async () => {
    const failure = Object.assign(new Error("refused"), {
      code: "ECONNREFUSED",
    });
    const { getter } = fakeClient({ insertError: failure });
    const log = vi.fn();
    const detach = vi.fn();
    expect(
      await writeLogRow(ROW, {
        client: getter,
        detach,
        log,
        breakerState: fresh(),
      }),
    ).toEqual({ status: "failed" });
    expect(log.mock.calls).toEqual([["write_failed", failure]]);
    expect(detach).not.toHaveBeenCalled();
  });

  test("a failing client import (no POSTGRES_PRISMA_URL) is write_failed with its code", async () => {
    const unset = Object.assign(new Error("POSTGRES_PRISMA_URL unset"), {
      code: "POSTGRES_PRISMA_URL_UNSET",
    });
    const log = vi.fn();
    expect(
      await writeLogRow(ROW, {
        client: () => Promise.reject(unset),
        detach: vi.fn(),
        log,
        breakerState: fresh(),
      }),
    ).toEqual({ status: "failed" });
    expect(logLine("write_failed", log.mock.calls[0][1])).toBe(
      "[recommendation-log] write_failed: Error [POSTGRES_PRISMA_URL_UNSET]",
    );
  });

  test("at the cap: capped, nothing inserted, breaker_tripped once per state", async () => {
    const { getter, rows } = fakeClient({ count: 3 });
    const log = vi.fn();
    const state = fresh();
    for (let i = 0; i < 2; i++) {
      expect(
        await writeLogRow(ROW, {
          client: getter,
          cap: 3,
          detach: vi.fn(),
          log,
          breakerState: state,
        }),
      ).toEqual({ status: "capped" });
    }
    expect(rows).toEqual([]);
    expect(log.mock.calls).toEqual([["breaker_tripped"]]);
  });

  test("the defaults are LOG_WRITE_BUDGET_MS and LOG_DAILY_CAP", async () => {
    const { getter, rows } = fakeClient({ count: LOG_DAILY_CAP - 1 });
    expect(
      (
        await writeLogRow(ROW, {
          client: getter,
          detach: vi.fn(),
          log: vi.fn(),
          breakerState: fresh(),
        })
      ).status,
    ).toBe("ok");
    expect(rows).toHaveLength(1);
    const capped = fakeClient({ count: LOG_DAILY_CAP });
    expect(
      (
        await writeLogRow(ROW, {
          client: capped.getter,
          detach: vi.fn(),
          log: vi.fn(),
          breakerState: fresh(),
        })
      ).status,
    ).toBe("capped");
  });
});

describe("log lines (S5.1d5)", () => {
  test("a failure prints its name and codes, never a message or host", () => {
    const error = Object.assign(
      new Error("connect ECONNREFUSED db.example.supabase.co:5432"),
      {
        name: "PrismaClientKnownRequestError",
        code: "P2010",
        meta: {
          driverAdapterError: {
            cause: { kind: "TableDoesNotExist", originalCode: "42P01" },
          },
        },
      },
    );
    const line = logLine("write_failed", error);
    expect(line).toBe(
      "[recommendation-log] write_failed: PrismaClientKnownRequestError [P2010 TableDoesNotExist 42P01]",
    );
    expect(line).not.toMatch(/supabase|5432|ECONNREFUSED db/);
  });

  test("an event without an error is the event alone", () => {
    expect(logLine("write_timeout")).toBe("[recommendation-log] write_timeout");
    expect(logLine("breaker_tripped")).toBe(
      "[recommendation-log] breaker_tripped",
    );
  });
});
