// T3 (AC-1, AC-3, AC-9; S0.3d6, S0.3d8, S0.3d16): createSyncHandler with an
// injected database, source and clock, behind the no-database barrier. Status
// to HTTP, the JSON body (dbBytes a number), Cache-Control, one log line per
// run, sanitized errors with the secret redacted, the per-run download
// directory removed on every outcome (with files in it, ADV.10), one fixed
// line per refusal (ADV.9), the non-local database refusal outside Vercel
// Production (ADV.7) and a 500 for an outcome the row may not show (ADV.4).
import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi, type Mock } from "vitest";
import { RATE_STEP_TIMEOUT_MS } from "../currency/consts";
import { fixtureFiles, STANDARD_IDENTIFIERS } from "./__fixtures__/build";
import { FakeDb, type FakeDbOptions } from "./__fixtures__/fake-db";
import { SYNC_DEADLINE_MS } from "./consts";
import { createFixtureSource, type MtgjsonSource } from "./source";
import type { SyncDeps, SyncResult } from "./sync";
import {
  createSyncHandler,
  databaseAllowed,
  NON_LOCAL_DATABASE_BODY,
  redactSecret,
  REFUSED_NON_LOCAL_LINE,
  REFUSED_SECRET_LINES,
  REFUSED_UNAUTHORIZED_LINE,
  SECRET_NOT_CONFIGURED_BODY,
  SYNC_TEMP_PREFIX,
  UNAUTHORIZED_BODY,
  type SyncHandlerDeps,
} from "./sync-handler";

const SECRET = "c0ffee-sync-secret-for-tests-only-0123456789abcdef";
const LOCAL_ENV = {
  POSTGRES_PRISMA_URL:
    "postgresql://postgres:postgres@localhost:5432/mox_market",
};
const NOW = new Date("2026-10-05T17:00:00.000Z");
const authorized = () =>
  new Request("http://localhost/api/prices/sync-mtgjson", {
    headers: { Authorization: `Bearer ${SECRET}` },
  });

/** Temp directories the handler made, with their existence during the run. */
function tempTracker() {
  const made: string[] = [];
  const existedDuringRun: boolean[] = [];
  return {
    made,
    existedDuringRun,
    makeTempDir: async () => {
      const dir = await mkdtemp(path.join(os.tmpdir(), SYNC_TEMP_PREFIX));
      made.push(dir);
      return dir;
    },
  };
}

function handlerWith(
  dbOptions: FakeDbOptions = { identifiers: STANDARD_IDENTIFIERS },
  overrides: Partial<SyncHandlerDeps> = {},
) {
  const db = new FakeDb(dbOptions);
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const temp = tempTracker();
  const sources: string[] = [];
  const handler = createSyncHandler({
    secret: () => SECRET,
    env: () => LOCAL_ENV,
    loadDb: async () => db,
    createSource: (dir: string): MtgjsonSource => {
      sources.push(dir);
      temp.existedDuringRun.push(existsSync(dir));
      return createFixtureSource(fixtureFiles());
    },
    makeTempDir: temp.makeTempDir,
    now: () => NOW,
    log,
    syncRate: fakeSyncRate,
    ...overrides,
  });
  return { handler, db, log, temp, sources };
}

const linesOf = (log: { info: Mock; warn: Mock; error: Mock }) => [
  ...log.info.mock.calls.map((c) => String(c[0])),
  ...log.warn.mock.calls.map((c) => String(c[0])),
  ...log.error.mock.calls.map((c) => String(c[0])),
];

/** S2.9: the rate step's outcome in these runs (a fake; the real step is T16's). */
const RATE_OK = Object.freeze({
  status: "ok",
  latestDate: "2026-10-02",
  latestRateE4: 13900,
  written: 1,
} as const);
const fakeSyncRate: NonNullable<SyncHandlerDeps["syncRate"]> = async () =>
  RATE_OK;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("status to HTTP and the body (T3)", () => {
  test("ok → 200, JSON with the run row's fields, dbBytes a number, no-store, one info line", async () => {
    const { handler, db, log } = handlerWith();
    const res = await handler(authorized());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("Content-Type")).toMatch(/application\/json/);
    const body = await res.json();
    expect(body).toEqual({
      status: "ok",
      runId: 1,
      sourceDate: "2026-10-05",
      sourceVersion: "5.3.0+20261005",
      rowsWritten: 7,
      rowsPruned: 0,
      unmappedUuids: 1,
      dbBytes: 100_000_000,
      staleRunsMarked: 0,
      phasesMs: expect.any(Object),
      referenceRate: RATE_OK,
    });
    expect(typeof body.dbBytes).toBe("number");
    for (const value of Object.values(body.phasesMs)) {
      expect(typeof value).toBe("number");
    }
    expect(Object.keys(body.phasesMs).sort()).toEqual(
      ["fetch", "identifiers", "parse", "prune", "total", "upserts"].sort(),
    );
    expect(db.matching(/unnest/)).toHaveLength(1);
    expect(log.info).toHaveBeenCalledTimes(1);
    expect(log.info.mock.calls[0][0]).toMatch(/run 1 ok: .*rows_written=7/);
    expect(log.warn).not.toHaveBeenCalled();
    expect(log.error).not.toHaveBeenCalled();
  });

  test.each([
    ["source_stale", 200, "info"],
    ["budget_stop", 200, "warn"],
    ["ok", 200, "info"],
    ["error", 500, "error"],
  ] as const)("%s → %s, logged with %s", async (status, http, level) => {
    const result: SyncResult = {
      status,
      runId: 9,
      sourceDate: "2026-10-05",
      sourceVersion: "5.3.0",
      rowsWritten: 0,
      rowsPruned: 4,
      unmappedUuids: 0,
      dbBytes: status === "error" ? null : 123,
      staleRunsMarked: 0,
      phasesMs: {
        fetch: 1,
        identifiers: 2,
        parse: 3,
        upserts: 4,
        prune: 5,
        total: 15,
      },
      error: status === "error" ? "SyncRefusedError: nope" : null,
      priceStats: null,
    };
    const { handler, log } = handlerWith(undefined, {
      runSync: async () => result,
    });
    const res = await handler(authorized());
    expect(res.status).toBe(http);
    const body = await res.json();
    expect(body.status).toBe(status);
    expect(body.runId).toBe(9);
    expect(body).not.toHaveProperty("priceStats");
    if (status === "error") {
      expect(body.error).toBe("SyncRefusedError: nope");
    } else {
      expect(body).not.toHaveProperty("error");
    }
    const other = (["info", "warn", "error"] as const).filter(
      (l) => l !== level,
    );
    expect(log[level]).toHaveBeenCalledTimes(1);
    for (const l of other) expect(log[l]).not.toHaveBeenCalled();
  });

  test("a real budget_stop run → 200", async () => {
    const { handler, db } = handlerWith({
      identifiers: STANDARD_IDENTIFIERS,
      sizes: [450_000_001],
    });
    const res = await handler(authorized());
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe("budget_stop");
    expect(db.matching(/unnest/)).toHaveLength(0);
  });

  test("a real error run (empty identifiers) → 500 with the summary and a sanitized error", async () => {
    const { handler } = handlerWith({ identifiers: [] });
    const res = await handler(authorized());
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toMatchObject({
      status: "error",
      runId: 1,
      rowsWritten: 0,
      dbBytes: null,
    });
    expect(body.error).toMatch(/identifiers not loaded/);
  });
});

describe("the database fails first (T3)", () => {
  test("the first query rejects (a paused Supabase) → 500 { status: error, runId: null }, no run row, one error line", async () => {
    const { handler, db, log } = handlerWith({
      failOn: {
        match: /^UPDATE/,
        nth: 1,
        error: new Error(
          `Can't reach database server at postgresql://user:pw-XYZZY@db.example.invalid:5432/postgres (${SECRET})`,
        ),
      },
    });
    const res = await handler(authorized());
    expect(res.status).toBe(500);
    const text = await res.text();
    const body = JSON.parse(text);
    expect(body).toEqual({
      status: "error",
      runId: null,
      error: expect.any(String),
      referenceRate: RATE_OK,
    });
    expect(db.matching(/INSERT INTO "price_sync_runs"/)).toHaveLength(0);
    expect(log.error).toHaveBeenCalledTimes(1);
    for (const line of [text, ...linesOf(log)]) {
      expect(line).not.toContain("pw-XYZZY");
      expect(line).not.toContain(SECRET);
    }
    expect(body.error).toContain("[redacted url]");
    expect(body.error).toContain("[redacted]");
  });

  test("loading the client throws (POSTGRES_PRISMA_URL unset, a TLS root that is not PEM) → 500 runId null, no temp directory", async () => {
    const { handler, log, temp } = handlerWith(undefined, {
      loadDb: async () => {
        throw new Error("POSTGRES_PRISMA_URL unset");
      },
    });
    const res = await handler(authorized());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      status: "error",
      runId: null,
      error: "Error: POSTGRES_PRISMA_URL unset",
    });
    expect(temp.made).toEqual([]);
    expect(log.error).toHaveBeenCalledTimes(1);
  });

  test("a TLS failure mid-run is sanitized in the body, the log and the run row", async () => {
    const { handler, db, log } = handlerWith({
      identifiers: STANDARD_IDENTIFIERS,
      failOn: {
        match: /unnest/,
        nth: 1,
        error: new Error(
          `self-signed certificate in certificate chain for postgres://u:pw-XYZZY@h:6543/db token=${SECRET}`,
        ),
      },
    });
    const res = await handler(authorized());
    expect(res.status).toBe(500);
    const text = await res.text();
    const finish = db.matching(/"rows_written" = \$3::int4/)[0];
    for (const line of [text, ...linesOf(log), String(finish.values[6])]) {
      expect(line).not.toContain("pw-XYZZY");
      expect(line).not.toContain(SECRET);
    }
  });
});

describe("the per-run download directory (T3, S0.3d6)", () => {
  test.each([
    ["ok", { identifiers: STANDARD_IDENTIFIERS }],
    ["error", { identifiers: [] }],
  ] as const)(
    "exists during the run and is removed after %s",
    async (_label, options) => {
      const { handler, temp, sources } = handlerWith(options);
      await handler(authorized());
      expect(temp.made).toHaveLength(1);
      expect(sources).toEqual(temp.made);
      expect(temp.existedDuringRun).toEqual([true]);
      expect(existsSync(temp.made[0])).toBe(false);
      expect(path.basename(temp.made[0])).toMatch(/^mox-mtgjson-/);
      expect(path.dirname(temp.made[0])).toBe(os.tmpdir());
    },
  );

  test("the default directory is created under os.tmpdir() and removed with the files the run wrote into it (ADV.10)", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "mox-handler-tmp-"));
    vi.stubEnv("TMPDIR", tmp);
    try {
      expect(os.tmpdir()).toBe(tmp);
      const held: string[][] = [];
      const db = new FakeDb({ identifiers: STANDARD_IDENTIFIERS });
      const handler = createSyncHandler({
        secret: () => SECRET,
        syncRate: fakeSyncRate,
        env: () => LOCAL_ENV,
        loadDb: async () => db,
        createSource: (dir) => {
          const source = createFixtureSource(fixtureFiles());
          return {
            ...source,
            async prepare(names) {
              // What the http source leaves behind: the files and a .part.
              for (const name of names) {
                await writeFile(path.join(dir, name), "downloaded");
                await writeFile(path.join(dir, `${name}.part`), "partial");
              }
              held.push((await readdir(dir)).sort());
              return source.prepare(names);
            },
          };
        },
        now: () => NOW,
        log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      });
      const res = await handler(authorized());
      expect(res.status).toBe(200);
      expect(held[0]).toEqual(["Meta.json", "Meta.json.part"]);
      expect(held[1]).toContain("AllPricesToday.json.gz");
      expect(await readdir(tmp)).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
      await rm(tmp, { recursive: true, force: true });
    }
  });

  test("is removed after a thrown fault, which answers 500 with no run row", async () => {
    const { handler, temp, log } = handlerWith(undefined, {
      runSync: async () => {
        throw new Error("unexpected");
      },
    });
    const res = await handler(authorized());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      status: "error",
      runId: null,
      error: "Error: unexpected",
      referenceRate: RATE_OK,
    });
    expect(temp.made).toHaveLength(1);
    expect(existsSync(temp.made[0])).toBe(false);
    expect(log.error).toHaveBeenCalledTimes(1);
  });

  test("two concurrent requests use different directories", async () => {
    const { handler, temp } = handlerWith();
    const [a, b] = await Promise.all([
      handler(authorized()),
      handler(authorized()),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(temp.made).toHaveLength(2);
    expect(temp.made[0]).not.toBe(temp.made[1]);
    for (const dir of temp.made) expect(existsSync(dir)).toBe(false);
  });

  test("a directory that cannot be created → 500 runId null, no run", async () => {
    const runSync = vi.fn<(deps: SyncDeps) => Promise<SyncResult>>();
    const { handler } = handlerWith(undefined, {
      makeTempDir: async () => {
        throw new Error("ENOSPC: no space left on device");
      },
      runSync,
    });
    const res = await handler(authorized());
    expect(res.status).toBe(500);
    expect((await res.json()).runId).toBeNull();
    expect(runSync).not.toHaveBeenCalled();
  });

  test("a removal failure is logged as a warning and the response stands", async () => {
    const { handler, log, temp } = handlerWith(undefined, {
      removeTempDir: async () => {
        throw new Error("EBUSY");
      },
    });
    const res = await handler(authorized());
    expect(res.status).toBe(200);
    expect(log.warn).toHaveBeenCalledTimes(1);
    expect(log.warn.mock.calls[0][0]).toMatch(/not removed/);
    for (const dir of temp.made)
      await rm(dir, { recursive: true, force: true });
  });
});

describe("the guard runs first (T3, AC-1)", () => {
  test.each([
    ["unset", undefined, `Bearer ${SECRET}`, 500],
    ["the placeholder", "replace-me", "Bearer replace-me", 500],
    ["set, wrong header", SECRET, "Bearer nope", 401],
    ["set, no header", SECRET, null, 401],
  ])(
    "CRON_SECRET %s → %s, no database, no directory, no source",
    async (_label, secret, header, status) => {
      const loadDb = vi.fn(async () => new FakeDb());
      const createSource = vi.fn();
      const temp = tempTracker();
      const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const handler = createSyncHandler({
        secret: () => secret,
        syncRate: fakeSyncRate,
        env: () => LOCAL_ENV,
        loadDb,
        createSource,
        makeTempDir: temp.makeTempDir,
        log,
      });
      const headers: Record<string, string> =
        header === null ? {} : { Authorization: header };
      const res = await handler(
        new Request("http://localhost/api/prices/sync-mtgjson", { headers }),
      );
      expect(res.status).toBe(status);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(loadDb).not.toHaveBeenCalled();
      expect(createSource).not.toHaveBeenCalled();
      expect(temp.made).toEqual([]);
      const text = await res.text();
      expect(text).not.toContain(SECRET);
      // ADV.9: exactly one fixed line, at error for 500 and warn for 401.
      if (status === 500) {
        expect(JSON.parse(text)).toEqual(SECRET_NOT_CONFIGURED_BODY);
        expect(log.error).toHaveBeenCalledTimes(1);
        expect(log.warn).not.toHaveBeenCalled();
      } else {
        expect(JSON.parse(text)).toEqual(UNAUTHORIZED_BODY);
        expect(log.warn).toHaveBeenCalledTimes(1);
        expect(log.warn.mock.calls[0]).toEqual([REFUSED_UNAUTHORIZED_LINE]);
        expect(log.error).not.toHaveBeenCalled();
      }
      expect(log.info).not.toHaveBeenCalled();
      for (const line of linesOf(log)) {
        expect(line).not.toContain(SECRET);
        if (header !== null) expect(line).not.toContain(header);
      }
    },
  );

  test.each([
    ["unset", undefined, "unset"],
    ["the placeholder", "replace-me", "placeholder"],
    ["padded", `${SECRET}\n`, "whitespace"],
    ["non-ASCII", `${SECRET}é`, "charset"],
    ["short", "short-secret", "short"],
  ] as const)(
    "CRON_SECRET %s → the %s line, exactly, and nothing else (ADV.9)",
    async (_label, secret, problem) => {
      const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const loadDb = vi.fn(async () => new FakeDb());
      const handler = createSyncHandler({
        secret: () => secret,
        syncRate: fakeSyncRate,
        env: () => LOCAL_ENV,
        loadDb,
        log,
      });
      for (const header of [`Bearer ${SECRET}x`, `Bearer ${SECRET}`]) {
        log.error.mockClear();
        const res = await handler(
          new Request("http://localhost/api/prices/sync-mtgjson", {
            headers: { Authorization: header },
          }),
        );
        expect(res.status).toBe(500);
        expect(log.error.mock.calls).toEqual([[REFUSED_SECRET_LINES[problem]]]);
        expect(String(log.error.mock.calls[0][0])).not.toContain(SECRET);
      }
      expect(log.warn).not.toHaveBeenCalled();
      expect(log.info).not.toHaveBeenCalled();
      expect(loadDb).not.toHaveBeenCalled();
    },
  );
});

describe("a non-local database outside Vercel Production (T3, ADV.7)", () => {
  const REMOTE = "postgresql://u:pw-XYZZY@db.example.invalid:5432/postgres";
  const refused = [
    ["a remote host", REMOTE],
    [
      "localhost with ?host=",
      "postgresql://u:p@localhost:5432/x?host=db.example.invalid",
    ],
    [
      "localhost with ?hostaddr=",
      "postgresql://u:p@localhost:5432/x?hostaddr=10.0.0.5",
    ],
    ["an IPv4-mapped IPv6 loopback", "postgresql://u:p@[::ffff:7f00:1]:5432/x"],
    ["::1 (not on the local list)", "postgresql://u:p@[::1]:5432/x"],
    ["a socket directory", "postgresql://u:p@localhost:5432/x?host=/tmp"],
    [
      "a remote host listed after localhost",
      "postgresql://u:p@localhost,db.example.invalid:5432/x",
    ],
    ["a URL that does not parse", "not a url"],
  ] as const;

  test.each(
    [undefined, "preview", "development"].flatMap((vercelEnv) =>
      refused.map(([label, url]) => [vercelEnv, label, url] as const),
    ),
  )(
    "VERCEL_ENV %s, %s → 500 before the client, the source or the directory",
    async (vercelEnv, _label, url) => {
      const loadDb = vi.fn(async () => new FakeDb());
      const createSource = vi.fn();
      const makeTempDir = vi.fn(async () => "/nonexistent");
      const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      const handler = createSyncHandler({
        secret: () => SECRET,
        syncRate: fakeSyncRate,
        env: () => ({ VERCEL_ENV: vercelEnv, POSTGRES_PRISMA_URL: url }),
        loadDb,
        createSource,
        makeTempDir,
        log,
      });
      const res = await handler(authorized());
      expect(res.status).toBe(500);
      const text = await res.text();
      expect(JSON.parse(text)).toEqual(NON_LOCAL_DATABASE_BODY);
      expect(loadDb).not.toHaveBeenCalled();
      expect(createSource).not.toHaveBeenCalled();
      expect(makeTempDir).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(log.error.mock.calls).toEqual([[REFUSED_NON_LOCAL_LINE]]);
      for (const line of [text, ...linesOf(log)]) {
        expect(line).not.toContain("pw-XYZZY");
        expect(line).not.toContain(SECRET);
      }
    },
  );

  test.each([
    ["VERCEL_ENV production with a remote host", "production", REMOTE],
    [
      "VERCEL_ENV unset with localhost",
      undefined,
      "postgresql://postgres:postgres@localhost:5432/x",
    ],
    [
      "VERCEL_ENV unset with 127.0.0.1",
      undefined,
      "postgresql://postgres:postgres@127.0.0.1:55432/x",
    ],
    [
      "VERCEL_ENV development with a localhost host parameter",
      "development",
      "postgresql://u:p@localhost:5432/x?host=localhost",
    ],
    [
      "POSTGRES_PRISMA_URL unset (the client's own load error answers)",
      undefined,
      undefined,
    ],
  ] as const)("%s → the run proceeds", async (_label, vercelEnv, url) => {
    const { handler, db } = handlerWith(undefined, {
      env: () => ({ VERCEL_ENV: vercelEnv, POSTGRES_PRISMA_URL: url }),
    });
    const res = await handler(authorized());
    expect(res.status).toBe(200);
    expect(db.matching(/unnest/)).toHaveLength(1);
  });

  test("databaseAllowed reads only VERCEL_ENV and POSTGRES_PRISMA_URL", () => {
    expect(databaseAllowed({})).toBe(true);
    expect(databaseAllowed({ POSTGRES_PRISMA_URL: "  " })).toBe(true);
    expect(
      databaseAllowed({
        VERCEL_ENV: "Production",
        POSTGRES_PRISMA_URL: REMOTE,
      }),
    ).toBe(false);
    expect(
      databaseAllowed({
        DATABASE_URL: REMOTE,
        POSTGRES_URL_NON_POOLING: REMOTE,
        POSTGRES_PRISMA_URL: "postgresql://u:p@LOCALHOST:5432/x",
      }),
    ).toBe(true);
  });
});

describe("an outcome the row may not show (T3, ADV.4)", () => {
  test("a run whose final update failed after the prune → 500, logged at error, the body keeps its status and the error", async () => {
    const { handler, db, log } = handlerWith({
      identifiers: STANDARD_IDENTIFIERS,
      failOn: {
        match: /"rows_written" = \$3::int4/,
        nth: 1,
        error: new Error("connection reset"),
      },
    });
    const res = await handler(authorized());
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toMatchObject({ status: "ok", runId: 1, rowsWritten: 7 });
    expect(body.error).toMatch(
      /outcome ok not recorded[\s\S]*connection reset/,
    );
    // Never rewritten as error: one finish statement, status ok.
    const finishes = db.matching(/"rows_written" = \$3::int4/);
    expect(finishes).toHaveLength(1);
    expect(finishes[0].values[1]).toBe("ok");
    expect(db.matching(/^DELETE/)).toHaveLength(1);
    expect(log.info).not.toHaveBeenCalled();
    // The sync's own line plus the handler's summary line.
    expect(log.error).toHaveBeenCalledTimes(2);
  });
});

describe("redactSecret", () => {
  test("replaces every occurrence and leaves other text alone", () => {
    expect(redactSecret("a SECRET b SECRET", "SECRET")).toBe(
      "a [redacted] b [redacted]",
    );
    expect(redactSecret("nothing here", "SECRET")).toBe("nothing here");
    expect(redactSecret("text", "")).toBe("text");
  });
});

// --- S2.9 T16 (Cron; S2.9d7): the reference-rate step ----------------------
describe("reference rate (S2.9)", () => {
  const syncResult = (status: SyncResult["status"]): SyncResult => ({
    status,
    runId: 9,
    sourceDate: "2026-10-05",
    sourceVersion: "5.3.0",
    rowsWritten: 0,
    rowsPruned: 0,
    unmappedUuids: 0,
    dbBytes: status === "error" ? null : 123,
    staleRunsMarked: 0,
    phasesMs: {
      fetch: 1,
      identifiers: 1,
      parse: 1,
      upserts: 1,
      prune: 1,
      total: 5,
    },
    error: status === "error" ? "SyncRefusedError: nope" : null,
    priceStats: null,
  });
  const PROVIDER_FAILED = {
    status: "provider_failed",
    latestDate: null,
    latestRateE4: null,
    written: 0,
  } as const;

  test.each([
    ["no header (401)", null],
    ["a wrong secret (401)", "Bearer nope"],
  ])("%s: the rate step never runs", async (_n, header) => {
    const syncRate = vi.fn(fakeSyncRate);
    const { handler } = handlerWith(undefined, { syncRate });
    const res = await handler(
      new Request("http://localhost/api/prices/sync-mtgjson", {
        headers: header === null ? {} : { Authorization: header },
      }),
    );
    expect(res.status).toBe(401);
    expect(syncRate).not.toHaveBeenCalled();
  });

  test("an unusable secret (500) and the non-local refusal: the rate step never runs", async () => {
    const syncRate = vi.fn(fakeSyncRate);
    const unset = handlerWith(undefined, { syncRate, secret: () => undefined });
    expect((await unset.handler(authorized())).status).toBe(500);
    const remote = handlerWith(undefined, {
      syncRate,
      env: () => ({
        POSTGRES_PRISMA_URL: "postgresql://u:p@db.example.invalid/x",
      }),
    });
    expect((await remote.handler(authorized())).status).toBe(500);
    expect(syncRate).not.toHaveBeenCalled();
  });

  test("runs concurrently with runSync: a slow sync does not delay the rate's start", async () => {
    const order: string[] = [];
    let releaseSync!: () => void;
    const syncRate = vi.fn(async () => {
      order.push("rate started");
      return RATE_OK;
    });
    const runSync = vi.fn(async () => {
      order.push("sync started");
      await new Promise<void>((resolve) => (releaseSync = resolve));
      order.push("sync finished");
      return syncResult("ok");
    });
    const { handler } = handlerWith(undefined, { syncRate, runSync });
    const pending = handler(authorized());
    await vi.waitFor(() => expect(runSync).toHaveBeenCalled());
    expect(order).toContain("rate started");
    expect(order).not.toContain("sync finished");
    releaseSync();
    const res = await pending;
    expect(res.status).toBe(200);
    expect(order.indexOf("rate started")).toBeLessThan(
      order.indexOf("sync finished"),
    );
  });

  test("the rate step gets the handler's db, never the MTGJson source", async () => {
    const syncRate = vi.fn(fakeSyncRate);
    const { handler, db } = handlerWith(undefined, {
      syncRate,
      runSync: async () => syncResult("ok"),
    });
    await handler(authorized());
    expect(syncRate).toHaveBeenCalledTimes(1);
    expect(syncRate.mock.calls[0][0].db).toBe(db);
  });

  test("the body carries referenceRate", async () => {
    const { handler } = handlerWith(undefined, {
      runSync: async () => syncResult("ok"),
    });
    const body = await (await handler(authorized())).json();
    expect(body.referenceRate).toEqual(RATE_OK);
  });

  test("MTGJson ok with the rate provider_failed answers 200", async () => {
    const { handler } = handlerWith(undefined, {
      runSync: async () => syncResult("ok"),
      syncRate: async () => PROVIDER_FAILED,
    });
    const res = await handler(authorized());
    expect(res.status).toBe(200);
    expect((await res.json()).referenceRate).toEqual(PROVIDER_FAILED);
  });

  test("MTGJson error with the rate ok answers 500", async () => {
    const { handler } = handlerWith(undefined, {
      runSync: async () => syncResult("error"),
    });
    const res = await handler(authorized());
    expect(res.status).toBe(500);
    expect((await res.json()).referenceRate).toEqual(RATE_OK);
  });

  test("a throwing rate step is caught: 200, provider_failed, one warn line", async () => {
    const { handler, log } = handlerWith(undefined, {
      runSync: async () => syncResult("ok"),
      syncRate: async () => {
        throw new Error(`boom ${SECRET}`);
      },
    });
    const res = await handler(authorized());
    expect(res.status).toBe(200);
    expect((await res.json()).referenceRate).toEqual(PROVIDER_FAILED);
    const warned = log.warn.mock.calls.map((c) => String(c[0]));
    expect(warned.some((l) => l.includes("reference_rate step threw"))).toBe(
      true,
    );
    for (const line of linesOf(log)) expect(line).not.toContain(SECRET);
  });

  test("a stalled rate write is bounded (Codex, PR #38): the response does not wait for it", async () => {
    vi.useFakeTimers();
    try {
      const { handler, log } = handlerWith(undefined, {
        runSync: async () => syncResult("ok"),
        // An upsert that never settles: a held lock or a dead connection.
        syncRate: () => new Promise<never>(() => {}),
        rateTimeoutMs: 30_000,
      });
      let settled = false;
      const pending = handler(authorized()).then((res) => {
        settled = true;
        return res;
      });
      await vi.advanceTimersByTimeAsync(29_999);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      const res = await pending;
      expect(res.status).toBe(200);
      expect((await res.json()).referenceRate).toEqual(PROVIDER_FAILED);
      const warned = log.warn.mock.calls.map((c) => String(c[0]));
      expect(warned).toContain(
        "[sync-mtgjson] reference_rate step exceeded 30000 ms; the stored rate is unchanged",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  test("the default rate budget is 30 s, well inside the 270 s deadline", () => {
    expect(RATE_STEP_TIMEOUT_MS).toBe(30_000);
    expect(RATE_STEP_TIMEOUT_MS).toBeLessThan(SYNC_DEADLINE_MS);
  });

  test("a throwing runSync still awaits the rate: 500 with referenceRate", async () => {
    const { handler } = handlerWith(undefined, {
      runSync: async () => {
        throw new Error("unexpected");
      },
    });
    const res = await handler(authorized());
    expect(res.status).toBe(500);
    expect((await res.json()).referenceRate).toEqual(RATE_OK);
  });

  test("by default the step uses the injected fetch, once, for the Bank of Canada URL", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () => new Response("{}"),
    );
    const { handler } = handlerWith(undefined, {
      runSync: async () => syncResult("ok"),
      syncRate: undefined,
      fetch,
    });
    const body = await (await handler(authorized())).json();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(String(fetch.mock.calls[0][0])).toMatch(
      /^https:\/\/www\.bankofcanada\.ca\/valet\/observations\/FXUSDCAD\/json\?recent=10$/,
    );
    expect(body.referenceRate.status).toBe("invalid");
  });
});
