// S5.1 T9's integration half (AC-7; C1.15 = A, S5.1d5): the daily breaker is
// a count(*) of rows created in the rolling last 24 hours. With the cap
// injected as 3: three recent rows skip the write and log breaker_tripped
// once per instance; two recent rows, or three older than 24 hours, write.
import type { PrismaClient } from "@/generated/prisma/client";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import { withClient } from "../../../tests/helpers/local-db";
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
import type { LogRow } from "./types";
import { writeLogRow, type LogWriteClient } from "./write";

const server = await probeScratchServer();

const ROW: LogRow = {
  cardId: "f3537373-ef54-4578-9d05-6216420ee349",
  setCode: "mh2",
  finish: "normal",
  appliedFinish: null,
  askingPriceCents: 2499,
  marketPriceCents: null,
  kind: "insufficient_data",
  confidence: "low",
  rawKind: "insufficient_data",
  adjustedKind: null,
  paramsVersion: "d722f7b5",
  category: {
    reservedList: false,
    age: "unknown",
    popularity: "unranked",
    formatProfile: "casual",
    digital: false,
  },
};

describe.runIf(IN_CI && !server.reachable)(
  "the daily breaker (CI without a database)",
  () => {
    test(CI_UNREACHABLE_TEST, () => {
      expect.fail("local Postgres unreachable in CI");
    });
  },
);

describe.skipIf(!server.reachable)("the daily breaker (T9)", () => {
  const serverUrl = server.url!;
  let db: ScratchDatabase;
  let client: PrismaClient;

  /** Seeds n rows created `hoursAgo` before the database's UTC now. */
  const seed = (n: number, hoursAgo: number) =>
    withClient(db.url, async (c) => {
      for (let i = 0; i < n; i++) {
        await c.query(
          `INSERT INTO recommendation_log
             (id, created_at, card_id, set_code, finish, asking_price_cents,
              kind, confidence, params_version, raw_kind)
           VALUES ($1, (now() AT TIME ZONE 'UTC') - make_interval(hours => $2),
                   'x', 'mh2', 'normal', 100, 'fair', 'high', 'd722f7b5', 'fair')`,
          [`seed${i}${hoursAgo}`.padEnd(24, "s"), hoursAgo],
        );
      }
    });

  const write = (state = { warned: false }, log = vi.fn()) =>
    writeLogRow(ROW, {
      client: asLogClient(client),
      cap: 3,
      budgetMs: 2_000,
      detach: vi.fn(),
      log,
      breakerState: state,
    });

  beforeAll(async () => {
    db = await migratedScratch(serverUrl, "mox_s51_brk");
    client = logClientFor(db.url);
  });

  beforeEach(async () => {
    await withClient(db.url, (c) => c.query("DELETE FROM recommendation_log"));
  });

  afterAll(async () => {
    await client?.$disconnect().catch(() => undefined);
    if (db) await dropScratchDatabase(serverUrl, db.name);
  });

  test("(a) 3 rows an hour old: capped, the count stays 3, breaker_tripped logged once across two calls", async () => {
    await seed(3, 1);
    const state = { warned: false };
    const log = vi.fn();
    expect(await write(state, log)).toEqual({ status: "capped" });
    expect(await write(state, log)).toEqual({ status: "capped" });
    expect(await logRowCount(db.url)).toBe(3);
    expect(log.mock.calls).toEqual([["breaker_tripped"]]);
  });

  test("(b) 2 recent rows: the call writes (3 in all)", async () => {
    await seed(2, 1);
    expect((await write()).status).toBe("ok");
    expect(await logRowCount(db.url)).toBe(3);
  });

  test("(c) 3 rows 25 hours old: the call writes", async () => {
    await seed(3, 25);
    expect((await write()).status).toBe("ok");
    expect(await logRowCount(db.url)).toBe(4);
  });

  // PR #28 review S51-UNHAPPY-2: the count and the insert are serialised by
  // one transaction-scoped advisory lock, so a burst at the threshold never
  // overshoots the cap, on one instance or across many.
  test("(d) 2 recent rows and 5 concurrent writes, cap 3: exactly 3 rows", async () => {
    await seed(2, 1);
    const clients = [client, logClientFor(db.url), logClientFor(db.url)];
    // Warm every pool, then hold each count's answer 50 ms, so the five
    // counts overlap whatever the scheduler does.
    await Promise.all(clients.map((c) => c.$queryRaw`SELECT 1`));
    try {
      const outcomes = await Promise.all(
        [0, 1, 2, 0, 1].map((i) =>
          writeLogRow(ROW, {
            client: async () => slowCount(clients[i]) as LogWriteClient,
            cap: 3,
            budgetMs: 5_000,
            detach: vi.fn(),
            log: vi.fn(),
            breakerState: { warned: false },
          }),
        ),
      );
      expect(await logRowCount(db.url)).toBe(3);
      expect(outcomes.filter((o) => o.status === "ok")).toHaveLength(1);
      expect(outcomes.filter((o) => o.status === "capped")).toHaveLength(4);
    } finally {
      for (const c of clients.slice(1)) {
        await c.$disconnect().catch(() => undefined);
      }
    }
  });
});

/**
 * The client (or, inside $transaction, the transaction client) with each
 * recommendationLog.count answer held 50 ms.
 */
function slowCount(target: object): unknown {
  return new Proxy(target, {
    get(obj, key, receiver) {
      const value = Reflect.get(obj, key, receiver);
      if (key === "recommendationLog") {
        return new Proxy(value as object, {
          get(model, name, r) {
            const fn = Reflect.get(model, name, r);
            if (name !== "count") return fn;
            return async (...args: unknown[]) => {
              const n = await (
                fn as (...a: unknown[]) => Promise<number>
              ).apply(model, args);
              await new Promise((done) => setTimeout(done, 50));
              return n;
            };
          },
        });
      }
      if (key === "$transaction") {
        return (fn: (tx: object) => unknown, options?: unknown) =>
          (value as (f: unknown, o?: unknown) => unknown).call(
            obj,
            (tx: object) => fn(slowCount(tx) as object),
            options,
          );
      }
      return typeof value === "function" ? value.bind(obj) : value;
    },
  });
}
