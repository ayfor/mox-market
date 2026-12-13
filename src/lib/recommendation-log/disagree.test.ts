// S5.2 T2, T3 (d), T4 (c), T7, T10's breaker unit half and T11 (d) to (f)
// (AC-1 to AC-5; S5.2d3, S5.2d4, S5.2d8, S5.2d9): the disagree chain against
// fakes. Malformed input never queries; the transaction issues exactly one
// updateMany with the three disagree columns; a repeat issues no
// transaction; every result carries only `status`; the default detach is
// after(); a detached failure is logged and never thrown; no log line
// carries an id, a reason or a session key.
import {
  DISAGREE_BREAKER_TRIP_MS,
  DISAGREE_COOKIELESS_LIMIT,
  DISAGREE_COOKIELESS_WINDOW_MS,
  DISAGREE_HOURLY_LIMIT,
} from "@/lib/ops/limits";
import { after } from "next/server";
import { describe, expect, test, vi } from "vitest";
import {
  disagreeBreakerAllows,
  disagreeWith,
  parseDisagreeRequest,
  ROW_ID_SHAPE,
  runDisagree,
  toDisagreeResult,
  type DisagreeClient,
  type DisagreeOutcome,
  type DisagreeTx,
} from "./disagree";
import { COOKIELESS_KEY, createDisagreeBucket } from "./disagree-bucket";
import { logLine, type LogEvent } from "./log";

vi.mock("next/server", () => ({ after: vi.fn() }));

const ROW = "k3j2h1g0f9e8d7c6b5a4z3y2";
const SESSION_A = "3b241101-e2bb-4255-8caf-4136c566a962";
const NOW = new Date("2026-12-12T12:00:00Z");

interface FakeOptions {
  readonly row?: { disagreed: boolean } | null;
  readonly count?: number;
  readonly updated?: number;
  readonly findFails?: unknown;
  readonly hang?: boolean;
}

function fake({
  row = { disagreed: false },
  count = 0,
  updated = 1,
  findFails,
  hang = false,
}: FakeOptions = {}) {
  const calls = {
    findUnique: [] as unknown[],
    transactions: 0,
    executeRaw: [] as string[],
    count: [] as unknown[],
    updateMany: [] as unknown[],
  };
  const tx: DisagreeTx = {
    recommendationLog: {
      count: async (args) => {
        calls.count.push(args);
        return count;
      },
      updateMany: async (args) => {
        calls.updateMany.push(args);
        return { count: updated };
      },
    },
    $executeRaw: async (query) => {
      calls.executeRaw.push(query.join("?"));
      return 1;
    },
  };
  const client: DisagreeClient = {
    recommendationLog: {
      findUnique: async (args) => {
        calls.findUnique.push(args);
        if (hang) return new Promise<never>(() => {});
        if (findFails !== undefined) throw findFails;
        return row;
      },
    },
    $transaction: async (fn) => {
      calls.transactions++;
      return fn(tx);
    },
  };
  return { calls, client: async () => client };
}

function sinkOf() {
  const events: { event: LogEvent; error?: unknown }[] = [];
  const printed: string[] = [];
  const log = (event: LogEvent, error?: unknown) => {
    events.push({ event, error });
    printed.push(logLine(event, error));
  };
  return { events, printed, log };
}

function deps(f: ReturnType<typeof fake>, extra: Record<string, unknown> = {}) {
  const sink = sinkOf();
  const bucket = createDisagreeBucket({ now: () => NOW.getTime() });
  return {
    sink,
    bucket,
    deps: {
      sessionKey: SESSION_A,
      client: f.client,
      bucket,
      missBucket: createDisagreeBucket({ now: () => NOW.getTime() }),
      now: () => NOW,
      log: sink.log,
      detach: vi.fn(),
      breakerState: { warned: false, trippedUntil: 0 },
      cookielessBudget: createDisagreeBucket({
        limit: DISAGREE_COOKIELESS_LIMIT,
        windowMs: DISAGREE_COOKIELESS_WINDOW_MS,
        maxKeys: 1,
        now: () => NOW.getTime(),
      }),
      cookielessState: { warnedAt: Number.NEGATIVE_INFINITY },
      ...extra,
    },
  };
}

describe("input refusal (T2)", () => {
  test("the row id shape is S5.1's cuid2", () => {
    expect(ROW_ID_SHAPE.test(ROW)).toBe(true);
    expect(ROW_ID_SHAPE.test("a" + "0".repeat(23))).toBe(true);
  });

  test.each([
    ["an empty id", { rowId: "", reason: "" }],
    ["one character", { rowId: "x", reason: "" }],
    ["an upper-case first letter", { rowId: "A" + "0".repeat(23), reason: "" }],
    ["25 characters", { rowId: "a".repeat(25), reason: "" }],
    ["SQL", { rowId: "' OR 1=1 --", reason: "" }],
    ["a number", { rowId: 42, reason: "" }],
    ["null", { rowId: null, reason: "" }],
    ["a non-object request", "k3j2h1g0f9e8d7c6b5a4z3y2"],
    ["a null request", null],
  ])("%s → not_found, no query, no token, no log line", async (_n, request) => {
    const f = fake();
    const { sink, bucket, deps: d } = deps(f);
    expect(await disagreeWith(request, d)).toStrictEqual({
      status: "not_found",
    });
    expect(f.calls.findUnique).toHaveLength(0);
    expect(f.calls.transactions).toBe(0);
    expect(bucket.spent(SESSION_A)).toBe(0);
    expect(sink.events).toEqual([]);
  });

  test("a reason that is not a string with a valid id is the flag alone", async () => {
    expect(parseDisagreeRequest({ rowId: ROW, reason: 42 })).toEqual({
      rowId: ROW,
      reason: "",
    });
    const f = fake();
    const { deps: d } = deps(f);
    expect(await disagreeWith({ rowId: ROW, reason: { x: 1 } }, d)).toEqual({
      status: "ok",
    });
    expect(f.calls.updateMany).toEqual([
      {
        where: { id: ROW, disagreed: false },
        data: { disagreed: true, disagreedAt: NOW, disagreeReason: null },
      },
    ]);
  });
});

describe("the write (T3 d, T4 c)", () => {
  test("one updateMany: where { id, disagreed: false }, data exactly the three disagree columns, the flag and time together", async () => {
    const f = fake();
    const { bucket, deps: d } = deps(f);
    const outcome = await runDisagree(
      { rowId: ROW, reason: "<b>x</b><script>alert(1)</script>" },
      d,
    );
    expect(outcome).toEqual({ status: "ok" });
    expect(f.calls.findUnique).toEqual([
      { where: { id: ROW }, select: { disagreed: true } },
    ]);
    expect(f.calls.transactions).toBe(1);
    expect(f.calls.executeRaw).toEqual([
      "SELECT pg_advisory_xact_lock(5200001)",
    ]);
    expect(f.calls.updateMany).toHaveLength(1);
    const [call] = f.calls.updateMany as {
      where: object;
      data: Record<string, unknown>;
    }[];
    expect(call.where).toStrictEqual({ id: ROW, disagreed: false });
    expect(Object.keys(call.data).sort()).toEqual([
      "disagreeReason",
      "disagreed",
      "disagreedAt",
    ]);
    expect(call.data).toStrictEqual({
      disagreed: true,
      disagreedAt: NOW,
      disagreeReason: "x",
    });
    // The session key never reaches a column.
    expect(JSON.stringify(call)).not.toContain(SESSION_A);
    expect(bucket.spent(SESSION_A)).toBe(1);
  });

  test("a row already disagreed answers ok with no transaction and no token", async () => {
    const f = fake({ row: { disagreed: true } });
    const { bucket, deps: d } = deps(f);
    expect(await runDisagree({ rowId: ROW, reason: "other" }, d)).toEqual({
      status: "already",
    });
    expect(f.calls.transactions).toBe(0);
    expect(bucket.spent(SESSION_A)).toBe(0);
    expect(await disagreeWith({ rowId: ROW, reason: "" }, d)).toEqual({
      status: "ok",
    });
  });

  test("zero rows updated (a concurrent repeat won) refunds the token", async () => {
    const f = fake({ updated: 0 });
    const { bucket, deps: d } = deps(f);
    expect(await runDisagree({ rowId: ROW, reason: "" }, d)).toEqual({
      status: "already",
    });
    expect(bucket.spent(SESSION_A)).toBe(0);
  });

  test("an unknown row warns disagree_not_found and spends no token", async () => {
    const f = fake({ row: null });
    const { sink, bucket, deps: d } = deps(f);
    expect(await disagreeWith({ rowId: ROW, reason: "" }, d)).toEqual({
      status: "not_found",
    });
    expect(sink.printed).toEqual(["[recommendation-log] disagree_not_found"]);
    expect(bucket.spent(SESSION_A)).toBe(0);
    expect(f.calls.transactions).toBe(0);
  });

  // PR #34 review (S52-ABUSE-2): unknown ids cost a lookup on logPrisma's
  // pool of 2, which S5.1's writer shares. A session that keeps its cookie
  // gets DISAGREE_HOURLY_LIMIT misses an hour; past that, an unknown-shaped
  // request answers not_found with no query and no log line.
  test("past the session's miss budget an id answers not_found with no lookup and no warning", async () => {
    const f = fake({ row: null });
    const missBucket = createDisagreeBucket({ now: () => NOW.getTime() });
    const { sink, bucket, deps: d } = deps(f, { missBucket });
    for (let i = 0; i < DISAGREE_HOURLY_LIMIT; i++) {
      expect(await disagreeWith({ rowId: ROW, reason: "" }, d)).toEqual({
        status: "not_found",
      });
    }
    expect(f.calls.findUnique).toHaveLength(DISAGREE_HOURLY_LIMIT);
    expect(sink.printed).toHaveLength(DISAGREE_HOURLY_LIMIT);
    expect(await disagreeWith({ rowId: ROW, reason: "" }, d)).toEqual({
      status: "not_found",
    });
    expect(f.calls.findUnique).toHaveLength(DISAGREE_HOURLY_LIMIT);
    expect(sink.printed).toHaveLength(DISAGREE_HOURLY_LIMIT);
    expect(bucket.spent(SESSION_A)).toBe(0);
    // Another session is unaffected.
    await disagreeWith(
      { rowId: ROW, reason: "" },
      { ...d, sessionKey: "9f1c2a4e-7b3d-4c8e-a1f0-5d6e7f8a9b0c" },
    );
    expect(f.calls.findUnique).toHaveLength(DISAGREE_HOURLY_LIMIT + 1);
  });

  test("a found row spends no miss", async () => {
    const f = fake();
    const missBucket = createDisagreeBucket({ now: () => NOW.getTime() });
    const { deps: d } = deps(f, { missBucket });
    await disagreeWith({ rowId: ROW, reason: "" }, d);
    expect(missBucket.spent(SESSION_A)).toBe(0);
  });

  test("a refused bucket answers rate_limited and writes nothing", async () => {
    const f = fake();
    const bucket = createDisagreeBucket({ limit: 0 });
    const { deps: d } = deps(f, { bucket });
    expect(await disagreeWith({ rowId: ROW, reason: "" }, d)).toEqual({
      status: "rate_limited",
    });
    expect(f.calls.transactions).toBe(0);
  });
});

describe("the daily breaker (T10 unit half)", () => {
  test("counts disagreedAt since now − 24 h; at the cap, capped, the token kept, warned once", async () => {
    const f = fake({ count: 2 });
    // tripMs 0: every call reaches the transaction, so the count is seen.
    const { sink, bucket, deps: d } = deps(f, { cap: 2, tripMs: 0 });
    expect(await runDisagree({ rowId: ROW, reason: "" }, d)).toEqual({
      status: "capped",
    });
    expect(await runDisagree({ rowId: ROW, reason: "" }, d)).toEqual({
      status: "capped",
    });
    expect(f.calls.count[0]).toEqual({
      where: {
        disagreedAt: { gte: new Date(NOW.getTime() - 24 * 60 * 60 * 1000) },
      },
    });
    expect(f.calls.updateMany).toHaveLength(0);
    expect(sink.printed).toEqual([
      "[recommendation-log] disagree_breaker_tripped",
    ]);
    // PR #34 security review, finding 1 (a): a capped outcome keeps its token.
    expect(bucket.spent(SESSION_A)).toBe(2);
    expect(toDisagreeResult({ status: "capped" })).toEqual({ status: "ok" });
  });

  // Security review, finding 1 (a): without the trip, a client looping on one
  // real row id meets its hourly limit; it used to get a transaction each time.
  test("at the cap, a looping session is rate_limited after DISAGREE_HOURLY_LIMIT transactions", async () => {
    const f = fake({ count: 2 });
    const { deps: d } = deps(f, { cap: 2, tripMs: 0 });
    const answers: string[] = [];
    for (let i = 0; i < 50; i++) {
      answers.push((await runDisagree({ rowId: ROW, reason: "" }, d)).status);
    }
    expect(f.calls.transactions).toBe(DISAGREE_HOURLY_LIMIT);
    expect(answers.filter((a) => a === "capped")).toHaveLength(
      DISAGREE_HOURLY_LIMIT,
    );
    expect(
      answers.slice(DISAGREE_HOURLY_LIMIT).every((a) => a === "rate_limited"),
    ).toBe(true);
  });

  // Security review, finding 1 (b): once tripped, the instance runs no query
  // at all for DISAGREE_BREAKER_TRIP_MS, for any session; then it re-checks.
  test("once tripped, every disagree answers capped with no query, no token, for DISAGREE_BREAKER_TRIP_MS", async () => {
    let clock = NOW.getTime();
    const f = fake({ count: 2 });
    const breakerState = { warned: false, trippedUntil: 0 };
    const { bucket, deps: d } = deps(f, {
      cap: 2,
      now: () => new Date(clock),
      breakerState,
    });
    expect((await runDisagree({ rowId: ROW, reason: "" }, d)).status).toBe(
      "capped",
    );
    expect(breakerState.trippedUntil).toBe(clock + DISAGREE_BREAKER_TRIP_MS);
    const other = { ...d, sessionKey: "9f1c2a4e-7b3d-4c8e-a1f0-5d6e7f8a9b0c" };
    for (let i = 0; i < 50; i++) {
      expect(
        await disagreeWith({ rowId: ROW, reason: "" }, i % 2 ? other : d),
      ).toStrictEqual({ status: "ok" });
    }
    expect(f.calls.findUnique).toHaveLength(1);
    expect(f.calls.transactions).toBe(1);
    expect(bucket.spent(SESSION_A)).toBe(1);
    expect(bucket.spent(other.sessionKey)).toBe(0);
    // At the edge it still holds; one ms past it the transaction runs again.
    clock += DISAGREE_BREAKER_TRIP_MS - 1;
    await runDisagree({ rowId: ROW, reason: "" }, d);
    expect(f.calls.transactions).toBe(1);
    clock += 1;
    await runDisagree({ rowId: ROW, reason: "" }, d);
    expect(f.calls.transactions).toBe(2);
    expect(breakerState.trippedUntil).toBe(clock + DISAGREE_BREAKER_TRIP_MS);
  });

  test("the trip time is 60 s and lives in src/lib/ops/limits.ts", () => {
    expect(DISAGREE_BREAKER_TRIP_MS).toBe(60_000);
  });

  test("under the cap it allows", async () => {
    const log = vi.fn();
    const tx = {
      recommendationLog: { count: async () => 1, updateMany: vi.fn() },
    };
    expect(await disagreeBreakerAllows(tx, { now: NOW, cap: 2, log })).toBe(
      true,
    );
    expect(log).not.toHaveBeenCalled();
  });
});

describe("no reason out (T7, AC-5)", () => {
  const OUTCOMES: DisagreeOutcome["status"][] = [
    "ok",
    "already",
    "rate_limited",
    "not_found",
    "malformed",
    "capped",
    "failed",
    "timeout",
  ];

  test.each(OUTCOMES)("%s serializes to exactly { status }", (status) => {
    const withReason = {
      status,
      reason: "secret",
      disagreeReason: "secret",
    } as unknown as DisagreeOutcome;
    const result = toDisagreeResult(withReason);
    expect(Object.keys(result)).toEqual(["status"]);
    expect(["ok", "rate_limited", "not_found"]).toContain(result.status);
  });

  test("ok, already, capped and timeout answer ok; not_found, malformed and failed answer not_found", () => {
    expect(
      OUTCOMES.map((status) => toDisagreeResult({ status }).status),
    ).toEqual([
      "ok",
      "ok",
      "rate_limited",
      "not_found",
      "not_found",
      "ok",
      "not_found",
      "ok",
    ]);
  });

  test("each path's resolved value has exactly the key status", async () => {
    const paths: [FakeOptions, Record<string, unknown>][] = [
      [{}, {}],
      [{ row: { disagreed: true } }, {}],
      [{ row: null }, {}],
      [{ count: 9 }, { cap: 1 }],
      [{ findFails: new Error("refused") }, {}],
      [{ hang: true }, { budgetMs: 5 }],
      [{}, { bucket: createDisagreeBucket({ limit: 0 }) }],
    ];
    for (const [options, extra] of paths) {
      const { deps: d } = deps(fake(options), extra);
      const result = await disagreeWith({ rowId: ROW, reason: "secret" }, d);
      expect(Object.keys(result)).toEqual(["status"]);
    }
  });
});

describe("bounded and fail-soft (T11 d to f)", () => {
  test("a rejected chain logs disagree_failed and answers not_found", async () => {
    const error = Object.assign(
      new Error("connect ECONNREFUSED db.example:5432"),
      {
        code: "ECONNREFUSED",
      },
    );
    const f = fake({ findFails: error });
    const { sink, deps: d } = deps(f);
    expect(await disagreeWith({ rowId: ROW, reason: "why" }, d)).toEqual({
      status: "not_found",
    });
    expect(sink.events.map((e) => e.event)).toEqual(["disagree_failed"]);
    expect(sink.printed[0]).toMatch(
      /^\[recommendation-log\] disagree_failed: Error/,
    );
    expect(sink.printed[0]).not.toMatch(/db\.example|5432/);
  });

  test("a failed transaction refunds the token", async () => {
    const f = fake();
    const bucket = createDisagreeBucket();
    const client: DisagreeClient = {
      recommendationLog: {
        findUnique: async () => ({ disagreed: false }),
      },
      $transaction: async () => {
        throw new Error("boom");
      },
    };
    const { deps: d } = deps(f, { client: async () => client, bucket });
    expect(await runDisagree({ rowId: ROW, reason: "" }, d)).toEqual({
      status: "failed",
    });
    expect(bucket.spent(SESSION_A)).toBe(0);
  });

  test("past the budget: disagree_timeout, the pending chain detached once, ok", async () => {
    const f = fake({ hang: true });
    const detach = vi.fn();
    const { sink, deps: d } = deps(f, { detach, budgetMs: 10 });
    const started = performance.now();
    expect(await disagreeWith({ rowId: ROW, reason: "" }, d)).toEqual({
      status: "ok",
    });
    expect(performance.now() - started).toBeLessThan(200);
    expect(sink.printed).toEqual(["[recommendation-log] disagree_timeout"]);
    expect(detach).toHaveBeenCalledTimes(1);
    expect(f.calls.findUnique).toHaveLength(1);
  });

  test("detach defaults to after() from next/server", async () => {
    vi.mocked(after).mockClear();
    const f = fake({ hang: true });
    const { deps: d } = deps(f, { budgetMs: 5 });
    delete (d as { detach?: unknown }).detach;
    await runDisagree({ rowId: ROW, reason: "" }, d);
    expect(after).toHaveBeenCalledTimes(1);
  });

  test("a detached task that rejects logs disagree_detached_failed and never throws", async () => {
    let reject!: (e: unknown) => void;
    const client: DisagreeClient = {
      recommendationLog: {
        findUnique: () => new Promise((_, r) => (reject = r)),
      },
      $transaction: async () => {
        throw new Error("unused");
      },
    };
    const tasks: Promise<unknown>[] = [];
    const { sink, deps: d } = deps(fake(), {
      client: async () => client,
      budgetMs: 5,
      detach: (t: Promise<unknown>) => tasks.push(t),
    });
    expect(await runDisagree({ rowId: ROW, reason: "" }, d)).toEqual({
      status: "timeout",
    });
    reject(new Error("late"));
    await expect(tasks[0]).resolves.toBeUndefined();
    expect(sink.events.map((e) => e.event)).toEqual([
      "disagree_timeout",
      "disagree_detached_failed",
    ]);
  });

  test("a detach that throws (after() outside a request) is logged, not thrown", async () => {
    const { sink, deps: d } = deps(fake({ hang: true }), {
      budgetMs: 5,
      detach: () => {
        throw new Error("outside a request scope");
      },
    });
    expect(await disagreeWith({ rowId: ROW, reason: "" }, d)).toEqual({
      status: "ok",
    });
    expect(sink.events.map((e) => e.event)).toEqual([
      "disagree_timeout",
      "disagree_detached_failed",
    ]);
  });

  test("no log line carries the id, the reason or the session key (a spy sink sees only events and errors)", async () => {
    const reason = "my secret reason";
    const runs: [FakeOptions, Record<string, unknown>][] = [
      [{ row: null }, {}],
      [{ count: 5 }, { cap: 1 }],
      [{ findFails: new Error("refused") }, {}],
      [{ hang: true }, { budgetMs: 5 }],
    ];
    const seen: unknown[][] = [];
    for (const [options, extra] of runs) {
      const spy = vi.fn((...args: unknown[]) => seen.push(args));
      const { deps: d } = deps(fake(options), { ...extra, log: spy });
      await runDisagree({ rowId: ROW, reason }, d);
    }
    expect(seen.length).toBeGreaterThanOrEqual(4);
    for (const args of seen) {
      expect(typeof args[0]).toBe("string");
      expect(args.length === 1 || args[1] instanceof Error).toBe(true);
      const printed = logLine(args[0] as LogEvent, args[1]);
      for (const secret of [ROW, reason, SESSION_A]) {
        expect(printed).not.toContain(secret);
      }
    }
  });
});

// PR #34 security review, finding 2: a request without a valid mm_session
// cookie spends from one per-instance budget before any query; past it the
// answer is rate_limited, nothing is stored for its key, and the trip is
// logged at most once per window.
describe("the cookieless budget (security review, finding 2)", () => {
  const OTHER = "00000000-0000-4000-8000-00000000000";

  test("past DISAGREE_COOKIELESS_LIMIT a minute, cookieless requests are rate_limited with no query and no stored key", async () => {
    let clock = NOW.getTime();
    const f = fake({ row: null });
    const budget = createDisagreeBucket({
      limit: DISAGREE_COOKIELESS_LIMIT,
      windowMs: DISAGREE_COOKIELESS_WINDOW_MS,
      maxKeys: 1,
      now: () => clock,
    });
    const missBucket = createDisagreeBucket({ now: () => clock });
    const {
      sink,
      bucket,
      deps: d,
    } = deps(f, {
      cookielessBudget: budget,
      missBucket,
      now: () => new Date(clock),
    });
    const answers: string[] = [];
    for (let i = 0; i < 100; i++) {
      const key = OTHER + String(i % 10);
      answers.push(
        (
          await disagreeWith(
            { rowId: ROW, reason: "" },
            { ...d, sessionKey: key, freshSession: true },
          )
        ).status,
      );
    }
    expect(
      answers
        .slice(0, DISAGREE_COOKIELESS_LIMIT)
        .every((a) => a === "not_found"),
    ).toBe(true);
    expect(
      answers
        .slice(DISAGREE_COOKIELESS_LIMIT)
        .every((a) => a === "rate_limited"),
    ).toBe(true);
    expect(f.calls.findUnique).toHaveLength(DISAGREE_COOKIELESS_LIMIT);
    // Cookieless keys never come back, so none is stored in either map.
    expect(missBucket.size()).toBe(0);
    expect(bucket.size()).toBe(0);
    expect(budget.spent(COOKIELESS_KEY)).toBe(DISAGREE_COOKIELESS_LIMIT);
    expect(
      sink.events.filter((e) => e.event === "disagree_cookieless_limited"),
    ).toHaveLength(1);
    // A session with a cookie is unaffected.
    expect((await disagreeWith({ rowId: ROW, reason: "" }, d)).status).toBe(
      "not_found",
    );
    expect(f.calls.findUnique).toHaveLength(DISAGREE_COOKIELESS_LIMIT + 1);
    // The window rolls: a minute on, cookieless requests pass again, and a
    // second trip logs once more.
    clock += DISAGREE_COOKIELESS_WINDOW_MS + 1;
    for (let i = 0; i < DISAGREE_COOKIELESS_LIMIT + 5; i++) {
      await disagreeWith(
        { rowId: ROW, reason: "" },
        { ...d, sessionKey: OTHER + "x", freshSession: true },
      );
    }
    expect(f.calls.findUnique).toHaveLength(2 * DISAGREE_COOKIELESS_LIMIT + 1);
    expect(
      sink.events.filter((e) => e.event === "disagree_cookieless_limited"),
    ).toHaveLength(2);
  });

  test("the limit is 30 a minute and lives in src/lib/ops/limits.ts", () => {
    expect(DISAGREE_COOKIELESS_LIMIT).toBe(30);
    expect(DISAGREE_COOKIELESS_WINDOW_MS).toBe(60_000);
  });

  test("a cookieless first disagree on a real row writes and stores its key (the issued cookie comes back)", async () => {
    const f = fake();
    const { bucket, deps: d } = deps(f);
    expect(
      await disagreeWith(
        { rowId: ROW, reason: "" },
        { ...d, freshSession: true },
      ),
    ).toStrictEqual({ status: "ok" });
    expect(f.calls.updateMany).toHaveLength(1);
    expect(bucket.spent(SESSION_A)).toBe(1);
  });
});
