// S2.9 T8 (Cron; S2.9d6, S2.9d7): syncReferenceRate with a fake fetch and a
// recording Db. Valid observations are upserted in one constant,
// parameterized statement; a provider that is down, slow or answers garbage
// writes nothing; an absurd rate is skipped and logged while the good rows
// are kept; a holiday gap keeps the last good rate; a failed upsert is
// db_failed; nothing ever throws, and the rate string is never parsed as a
// float.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { Db } from "../mtgjson/store";
import { RATE_FETCH_TIMEOUT_MS, RATE_URL } from "./consts";
import { parseRateE4, syncReferenceRate, UPSERT_RATES_SQL } from "./rate-sync";

const obs = (d: string, v: unknown) => ({ d, FXUSDCAD: { v } });
const VALET_OK = {
  terms: { url: "https://www.bankofcanada.ca/terms/" },
  seriesDetail: { FXUSDCAD: { label: "USD/CAD" } },
  observations: [
    obs("2026-12-07", "1.4239"),
    obs("2026-12-08", "1.4256"),
    obs("2026-12-09", "1.4288"),
    obs("2026-12-10", "1.4378"),
    obs("2026-12-11", "1.4371"),
  ],
};
const VALET_GAP = {
  observations: [
    obs("2026-12-22", "1.3900"),
    obs("2026-12-23", "1.3912"),
    obs("2026-12-24", "1.3925"),
  ],
};
const VALET_ABSURD = {
  observations: [...VALET_OK.observations, obs("2026-12-12", "5.0000")],
};

/** A Db that records every statement and keeps an in-memory table. */
function recordingDb(fail?: Error) {
  const calls: { text: string; values: readonly unknown[] }[] = [];
  const table = new Map<string, number>();
  const db: Db = {
    async query(text, values = []) {
      calls.push({ text, values });
      if (fail) throw fail;
      const [, , dates, rates] = values as [string, string, string[], number[]];
      let changed = 0;
      dates.forEach((d, i) => {
        if (table.get(d) !== rates[i]) changed++;
        table.set(d, rates[i]);
      });
      return { rowCount: changed, rows: [] };
    },
  };
  return { db, calls, table };
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const quietLog = () => ({ info: vi.fn(), warn: vi.fn() });

afterEach(() => {
  vi.useRealTimers();
});

describe("syncReferenceRate (T8)", () => {
  test("VALET_OK upserts five rows in one statement; ok, latest 2026-12-11 14371", async () => {
    const { db, calls } = recordingDb();
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      jsonResponse(VALET_OK),
    );
    const log = quietLog();
    const result = await syncReferenceRate({ db, fetch, log });
    expect(result).toEqual({
      status: "ok",
      latestDate: "2026-12-11",
      latestRateE4: 14371,
      written: 5,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(String(fetch.mock.calls[0][0])).toBe(RATE_URL);
    expect(calls).toHaveLength(1);
    expect(calls[0].text).toBe(UPSERT_RATES_SQL);
    expect(calls[0].values).toEqual([
      "FXUSDCAD",
      "bank-of-canada-valet",
      ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"],
      [14239, 14256, 14288, 14378, 14371],
    ]);
    expect(log.info).toHaveBeenCalledTimes(1);
    expect(log.info.mock.calls[0][0]).toMatch(
      /reference_rate ok: .*latest_date=2026-12-11 latest_rate_e4=14371 written=5/,
    );
  });

  test("a re-run of the same body writes nothing new", async () => {
    const { db } = recordingDb();
    const fetch = vi.fn(async () => jsonResponse(VALET_OK));
    await syncReferenceRate({ db, fetch, log: quietLog() });
    expect(
      (await syncReferenceRate({ db, fetch, log: quietLog() })).written,
    ).toBe(0);
  });

  test("the SQL is a constant: values bound, conflict updates only a changed rate", () => {
    expect(UPSERT_RATES_SQL).toMatch(/unnest\(\$3::date\[\], \$4::int4\[\]\)/);
    expect(UPSERT_RATES_SQL).toMatch(/ON CONFLICT \("series", "date"\)/);
    expect(UPSERT_RATES_SQL).toMatch(/IS DISTINCT FROM EXCLUDED\."rate_e4"/);
    expect(UPSERT_RATES_SQL).not.toMatch(/DELETE/i);
  });

  test.each([
    [
      "fetch rejects",
      async () => Promise.reject(new TypeError("fetch failed")),
    ],
    ["a 503", async () => jsonResponse({ message: "down" }, 503)],
    ["a 404", async () => jsonResponse({}, 404)],
  ])(
    "provider down (%s): provider_failed, no query, warn logged",
    async (_n, impl) => {
      const { db, calls } = recordingDb();
      const log = quietLog();
      const result = await syncReferenceRate({ db, fetch: vi.fn(impl), log });
      expect(result).toEqual({
        status: "provider_failed",
        latestDate: null,
        latestRateE4: null,
        written: 0,
      });
      expect(calls).toHaveLength(0);
      expect(log.warn).toHaveBeenCalledTimes(1);
    },
  );

  test("a fetch past its budget is aborted: provider_failed (default 8,000 ms)", async () => {
    // AbortSignal.timeout runs on real timers; a 30 ms budget stands in.
    const { db, calls } = recordingDb();
    const fetch = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(init.signal!.reason),
          );
        }),
    );
    const result = await syncReferenceRate({
      db,
      fetch: fetch as unknown as typeof globalThis.fetch,
      log: quietLog(),
      timeoutMs: 30,
    });
    expect(result.status).toBe("provider_failed");
    expect(fetch.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
    expect(calls).toHaveLength(0);
    expect(RATE_FETCH_TIMEOUT_MS).toBe(8_000);
  });

  test.each([
    ["an HTML page", "<html>"],
    ["an empty object", {}],
    ["observations not an array", { observations: "x" }],
    ["an array body", []],
    ["no observations", { observations: [] }],
    ["value abc", { observations: [obs("2026-12-11", "abc")] }],
    ["value empty", { observations: [obs("2026-12-11", "")] }],
    ["value null", { observations: [obs("2026-12-11", null)] }],
    [
      "value 1.43715 (five decimals)",
      { observations: [obs("2026-12-11", "1.43715")] },
    ],
    ["value -1.4", { observations: [obs("2026-12-11", "-1.4")] }],
    ["value as a number", { observations: [obs("2026-12-11", 1.4371)] }],
    ["date 2026-02-30", { observations: [obs("2026-02-30", "1.4371")] }],
    ["date 2026-12-1", { observations: [obs("2026-12-1", "1.4371")] }],
    ["an observation that is not an object", { observations: [null, 7] }],
  ])("garbage (%s): invalid, no query", async (_n, body) => {
    const { db, calls } = recordingDb();
    const result = await syncReferenceRate({
      db,
      fetch: vi.fn(async () => jsonResponse(body)),
      log: quietLog(),
    });
    expect(result.status).toBe("invalid");
    expect(result.written).toBe(0);
    expect(calls).toHaveLength(0);
  });

  test("VALET_ABSURD: the five good rows written, 2026-12-12 at 5.0000 skipped and logged", async () => {
    const { db, calls } = recordingDb();
    const log = quietLog();
    const result = await syncReferenceRate({
      db,
      fetch: vi.fn(async () => jsonResponse(VALET_ABSURD)),
      log,
    });
    expect(result).toMatchObject({
      status: "ok",
      latestDate: "2026-12-11",
      latestRateE4: 14371,
      written: 5,
    });
    expect((calls[0].values[2] as string[]).includes("2026-12-12")).toBe(false);
    const warned = log.warn.mock.calls.map((c) => String(c[0]));
    expect(warned.some((l) => l.includes("2026-12-12"))).toBe(true);
  });

  test.each([
    ["0.4999", null],
    ["3.0001", null],
  ])(
    "a rate outside 0.5 to 3.0 (%s) alone is invalid and keeps the last good rate",
    async (v) => {
      const { db, calls } = recordingDb();
      const result = await syncReferenceRate({
        db,
        fetch: vi.fn(async () =>
          jsonResponse({ observations: [obs("2026-12-11", v)] }),
        ),
        log: quietLog(),
      });
      expect(result.status).toBe("invalid");
      expect(calls).toHaveLength(0);
    },
  );

  test("a holiday gap, then an empty day: the second run writes nothing and the latest stays 2026-12-24", async () => {
    const { db, table } = recordingDb();
    await syncReferenceRate({
      db,
      fetch: vi.fn(async () => jsonResponse(VALET_GAP)),
      log: quietLog(),
    });
    const second = await syncReferenceRate({
      db,
      fetch: vi.fn(async () => jsonResponse({ observations: [] })),
      log: quietLog(),
    });
    expect(second.status).toBe("invalid");
    expect([...table.keys()].sort().at(-1)).toBe("2026-12-24");
    expect(table.get("2026-12-24")).toBe(13925);
  });

  test("the upsert rejecting (42P01, no table yet): db_failed, warn logged, never throws", async () => {
    const missing = Object.assign(
      new Error('relation "reference_rates" does not exist'),
      { code: "42P01" },
    );
    const { db } = recordingDb(missing);
    const log = quietLog();
    const result = await syncReferenceRate({
      db,
      fetch: vi.fn(async () => jsonResponse(VALET_OK)),
      log,
    });
    expect(result).toEqual({
      status: "db_failed",
      latestDate: "2026-12-11",
      latestRateE4: 14371,
      written: 0,
    });
    expect(log.warn).toHaveBeenCalledTimes(1);
    expect(log.warn.mock.calls[0][0]).toMatch(/reference_rate db_failed/);
  });

  test("an error with a URL or the secret is sanitized and redacted", async () => {
    const log = quietLog();
    await syncReferenceRate({
      db: recordingDb().db,
      fetch: vi.fn(async () => {
        throw new Error("connect https://user:pw@example.invalid/x s3cret");
      }),
      log,
      redact: (t) => t.split("s3cret").join("[redacted]"),
    });
    const line = String(log.warn.mock.calls[0][0]);
    expect(line).not.toContain("pw@");
    expect(line).not.toContain("s3cret");
  });
});

describe("parseRateE4 (T8)", () => {
  test.each([
    ["1.4371", 14371],
    ["1.4", 14000],
    ["0.75", 7500],
    ["12.0001", 120001],
    ["1.43715", null],
    ["1", null],
    [".5", null],
    ["1,4371", null],
    [" 1.4371", null],
    [1.4371, null],
  ])("%j → %j", (text, expected) => {
    expect(parseRateE4(text)).toBe(expected);
  });

  test("the module never parses the rate as a float", () => {
    const source = readFileSync(path.join(__dirname, "rate-sync.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(source).not.toMatch(/parseFloat|Number\(/);
  });
});
