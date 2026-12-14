// S2.9 T7 (AC-5; S2.9d4, S2.9d8, S2.9d10): the stored rate as the page uses
// it. Every failure is `unavailable` with its reason and nothing throws; a
// rate older than 8 days is stale; the read is raced to 500 ms warm and
// 3,000 ms cold; a failure logs at most once per reader per 10 minutes.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  HISTORY_COLD_TIMEOUT_MS,
  HISTORY_TIMEOUT_MS,
} from "../evaluation/consts";
import { RATE_LOG_INTERVAL_MS } from "./consts";
import {
  daysBetween,
  loadUsableRate,
  type RateReader,
  type StoredRate,
} from "./load-rate";

const ROW = { date: "2026-12-11", rateE4: 14371 };
const reader = (
  latest: () => Promise<StoredRate | null>,
  warm = true,
): RateReader => ({ latest, isWarm: () => warm });
const rows = (row: StoredRate | null) => reader(async () => row);

const missingTable = Object.assign(
  new Error('relation "reference_rates" does not exist'),
  {
    name: "PrismaClientKnownRequestError",
    code: "P2010",
    meta: { driverAdapterError: { cause: { originalCode: "42P01" } } },
  },
);

describe("loadUsableRate (T7)", () => {
  test("a row is ok", async () => {
    expect(
      await loadUsableRate({
        reader: rows(ROW),
        asOf: "2026-12-13",
        log: vi.fn(),
      }),
    ).toEqual({ status: "ok", rateE4: 14371, date: "2026-12-11" });
  });

  test("the reader is asked for FXUSDCAD on or before asOf", async () => {
    const latest = vi.fn(async () => ROW);
    await loadUsableRate({
      reader: { latest },
      asOf: "2026-12-13",
      log: vi.fn(),
    });
    expect(latest).toHaveBeenCalledExactlyOnceWith("FXUSDCAD", "2026-12-13");
  });

  test("no row (an empty table) is missing, and is not logged", async () => {
    const log = vi.fn();
    expect(
      await loadUsableRate({ reader: rows(null), asOf: "2026-12-13", log }),
    ).toEqual({ status: "unavailable", why: "missing" });
    expect(log).not.toHaveBeenCalled();
  });

  test.each([
    ["7 days old is ok", "2026-12-18", "ok"],
    ["8 days old is ok", "2026-12-19", "ok"],
    ["9 days old is stale", "2026-12-20", "stale"],
  ])("%s", async (_n, asOf, status) => {
    const result = await loadUsableRate({
      reader: rows(ROW),
      asOf,
      log: vi.fn(),
    });
    expect(result.status === "ok" ? "ok" : result.why).toBe(status);
  });

  test.each([
    [
      "2026-12-29, 5 days after the last observation, is ok",
      "2026-12-29",
      "ok",
    ],
    // Critique S29-SCHEMA-2: the worst case with every run succeeding. The
    // 2026-12-29 observation is first stored by the 2026-12-30 17:00 UTC
    // run, so a request earlier that day still reads 2026-12-24.
    [
      "2026-12-30 before the cron, 6 days (the worst case with no failed run), is ok",
      "2026-12-30",
      "ok",
    ],
    ["2026-12-31, 7 days, is ok", "2026-12-31", "ok"],
    ["2027-01-01, 8 days, is ok", "2027-01-01", "ok"],
    ["2027-01-02, 9 days, is stale", "2027-01-02", "stale"],
  ])("holiday gap (latest 2026-12-24): %s", async (_n, asOf, status) => {
    const result = await loadUsableRate({
      reader: rows({ date: "2026-12-24", rateE4: 13925 }),
      asOf,
      log: vi.fn(),
    });
    expect(result.status === "ok" ? "ok" : result.why).toBe(status);
  });

  test("a missing table (42P01) is failed, logged once with its codes and no message", async () => {
    const log = vi.fn();
    const result = await loadUsableRate({
      reader: reader(async () => {
        throw missingTable;
      }),
      asOf: "2026-12-13",
      log,
    });
    expect(result).toEqual({ status: "unavailable", why: "failed" });
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "[currency] rate_read_failed: PrismaClientKnownRequestError P2010 42P01",
    );
  });

  test.each([
    [
      "a date that is not a calendar date",
      { date: "2026-02-30", rateE4: 14371 },
    ],
    ["rate_e4 4999", { date: "2026-12-11", rateE4: 4999 }],
    ["rate_e4 30001", { date: "2026-12-11", rateE4: 30001 }],
    ["rate_e4 1.5", { date: "2026-12-11", rateE4: 1.5 }],
    ["rate_e4 as text", { date: "2026-12-11", rateE4: "14371" }],
    ["a date after asOf", { date: "2026-12-14", rateE4: 14371 }],
  ])("a malformed row (%s) is malformed", async (_n, row) => {
    expect(
      await loadUsableRate({
        reader: rows(row),
        asOf: "2026-12-13",
        log: vi.fn(),
      }),
    ).toEqual({ status: "unavailable", why: "malformed" });
  });

  test("a reader that throws synchronously never throws out", async () => {
    const result = await loadUsableRate({
      reader: {
        latest: () => {
          throw new TypeError("boom");
        },
      },
      asOf: "2026-12-13",
      log: vi.fn(),
    });
    expect(result).toEqual({ status: "unavailable", why: "failed" });
  });

  test("daysBetween counts calendar days", () => {
    expect(daysBetween("2026-12-11", "2026-12-13")).toBe(2);
    expect(daysBetween("2026-12-24", "2027-01-01")).toBe(8);
  });
});

describe("the race (T7)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test.each([
    ["warm", true, HISTORY_TIMEOUT_MS],
    ["cold", false, HISTORY_COLD_TIMEOUT_MS],
  ])(
    "a read that never settles is timeout at %s's budget",
    async (_n, warm, budget) => {
      const pending = loadUsableRate({
        reader: reader(() => new Promise(() => {}), warm),
        asOf: "2026-12-13",
        log: vi.fn(),
      });
      let settled = false;
      void pending.then(() => (settled = true));
      await vi.advanceTimersByTimeAsync(budget - 1);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await pending).toEqual({ status: "unavailable", why: "timeout" });
      expect([500, 3000]).toContain(budget);
    },
  );
});

describe("the log limit (T7)", () => {
  test("logs at most one warn per 600,000 ms per reader", async () => {
    const log = vi.fn();
    let now = 1_000_000;
    const failing = reader(async () => {
      throw missingTable;
    });
    const run = () =>
      loadUsableRate({
        reader: failing,
        asOf: "2026-12-13",
        log,
        clock: () => now,
      });
    await run();
    await run();
    now += RATE_LOG_INTERVAL_MS - 1;
    await run();
    expect(log).toHaveBeenCalledTimes(1);
    now += 1;
    await run();
    expect(log).toHaveBeenCalledTimes(2);
    expect(RATE_LOG_INTERVAL_MS).toBe(600_000);
    // Another reader instance has its own limit.
    await loadUsableRate({
      reader: reader(async () => {
        throw missingTable;
      }),
      asOf: "2026-12-13",
      log,
      clock: () => now,
    });
    expect(log).toHaveBeenCalledTimes(3);
  });
});
