// S2.9 T21: the code-first proof (S2.9d4). A scratch database deployed from
// a copy of the migrations holding 0000 to 0002 only, so it has no
// reference_rates, as production has before Josh runs 0003. Against it:
// the real reader rejects with 42P01, loadUsableRate is `unavailable`
// (`failed`), a USD evaluation is the same as with no rate and never reads
// one, a CAD evaluation is `currency_unavailable`, the cron's rate step is
// `db_failed`, and the MTGJson half of the handler still answers 200 with
// its run row. Then 0003 is deployed onto the same database: an empty table
// is `missing`, a row 9 days old `stale`, a current row ok. Localhost only
// (S0.1d10); skips with a warning without a server, fails in CI.
import type { PrismaClient } from "@/generated/prisma/client";
import {
  ESPER_SENTINEL_PRINTS,
  scryfallCard,
} from "@/lib/__fixtures__/esper-sentinel-prints";
import {
  buildEvaluation,
  type EvaluationDeps,
  type EvaluationQuery,
} from "@/lib/evaluation/build-evaluation";
import { emptyHistoryReader } from "@/lib/evaluation/history-reader";
import {
  fixtureFiles,
  STANDARD_IDENTIFIERS,
  NOW as SYNC_NOW,
} from "@/lib/mtgjson/__fixtures__/build";
import { createFixtureSource } from "@/lib/mtgjson/source";
import { upsertIdentifierChunk, type Db } from "@/lib/mtgjson/store";
import { createSyncHandler } from "@/lib/mtgjson/sync-handler";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { withClient } from "../../../tests/helpers/local-db";
import { logClientFor, migratedScratch } from "../../../tests/helpers/log-db";
import {
  CI_UNREACHABLE_TEST,
  dropScratchDatabase,
  IN_CI,
  prismaCli,
  probeScratchServer,
  type ScratchDatabase,
} from "../../../tests/helpers/scratch-db";
import { RATE_URL } from "./consts";
import { loadUsableRate, type RateResult } from "./load-rate";
import { createRateReader } from "./rate-reader";
import { syncReferenceRate } from "./rate-sync";

const server = await probeScratchServer();
const NOW = new Date("2026-10-10T12:00:00.000Z");
const AS_OF = "2026-10-10";
const SECRET = "rate-reader-int-secret-0123456789abcdef0123456789";

const VALET = {
  observations: [
    { d: "2026-10-08", FXUSDCAD: { v: "1.3912" } },
    { d: "2026-10-09", FXUSDCAD: { v: "1.3900" } },
  ],
};

describe.runIf(IN_CI && !server.reachable)(
  "the code-first proof (CI without a database)",
  () => {
    test(CI_UNREACHABLE_TEST, () => {
      expect.fail("local Postgres unreachable in CI");
    });
  },
);

describe.skipIf(!server.reachable)(
  "the code-first proof: a database at 0002, then 0003 (S2.9 T21)",
  () => {
    const serverUrl = server.url!;
    let db: ScratchDatabase;
    let prisma: PrismaClient;
    let client: pg.Client;
    let pgDb: Db;

    beforeAll(async () => {
      db = await migratedScratch(serverUrl, "mox_s29_code_first", [
        "0000_baseline",
        "0001_price_history",
        "0002_recommendation_log",
      ]);
      prisma = logClientFor(db.url);
      client = new pg.Client({ connectionString: db.url });
      await client.connect();
      pgDb = {
        query: (text, values) =>
          client.query(text, values === undefined ? undefined : [...values]),
      };
    });

    afterAll(async () => {
      await prisma?.$disconnect().catch(() => undefined);
      await client?.end().catch(() => undefined);
      if (db) await dropScratchDatabase(serverUrl, db.name);
    });

    const reader = () => createRateReader(async () => prisma);

    const scryfall = {
      getCardByName: vi.fn(async () => scryfallCard({})),
      getAllPrintings: vi.fn(async () => [...ESPER_SENTINEL_PRINTS]),
    };
    const depsWith = (rate: EvaluationDeps["rate"]): EvaluationDeps => ({
      scryfall,
      reader: emptyHistoryReader,
      now: () => NOW,
      log: () => undefined,
      rate,
    });
    const query = (
      price: "usd" | "cad",
      display: "usd" | "cad" = price,
    ): EvaluationQuery => ({
      card: "Esper Sentinel",
      askingPriceCents: 7499,
      finish: "normal",
      currency: { price, display },
    });

    describe("before 0003: no reference_rates", () => {
      test("the table is absent", async () => {
        const { rows } = await client.query(
          `SELECT to_regclass('public.reference_rates') AS t`,
        );
        expect(rows).toEqual([{ t: null }]);
      });

      test("the real reader rejects with 42P01", async () => {
        const error = await reader()
          .latest("FXUSDCAD", AS_OF)
          .then(
            () => null,
            (e: unknown) => e,
          );
        expect(error).not.toBeNull();
        expect(
          JSON.stringify(error, Object.getOwnPropertyNames(error)),
        ).toMatch(/42P01|does not exist/);
      });

      test("loadUsableRate is unavailable (failed), and does not throw", async () => {
        const log = vi.fn();
        expect(
          await loadUsableRate({ reader: reader(), asOf: AS_OF, log }),
        ).toEqual({ status: "unavailable", why: "failed" });
        expect(log).toHaveBeenCalledTimes(1);
      });

      test("a USD evaluation with the real reader equals one with no rate, and never reads it", async () => {
        const real = vi.fn((asOf: string) =>
          loadUsableRate({ reader: reader(), asOf, log: () => undefined }),
        );
        const none = vi.fn(
          async (): Promise<RateResult> => ({
            status: "unavailable",
            why: "missing",
          }),
        );
        const withReal = await buildEvaluation(query("usd"), depsWith(real));
        const withNone = await buildEvaluation(query("usd"), depsWith(none));
        expect(withReal.status).toBe("ok");
        expect(withReal).toEqual(withNone);
        expect(real).not.toHaveBeenCalled();
      });

      test("a USD price with a CAD preference falls back to USD with the note", async () => {
        const result = await buildEvaluation(
          query("usd", "cad"),
          depsWith((asOf) =>
            loadUsableRate({ reader: reader(), asOf, log: () => undefined }),
          ),
        );
        expect(result).toMatchObject({
          status: "ok",
          askingPriceCents: 7499,
          currency: { display: "usd", rateUnavailable: true },
        });
      });

      test("a CAD evaluation is currency_unavailable", async () => {
        expect(
          await buildEvaluation(
            query("cad"),
            depsWith((asOf) =>
              loadUsableRate({ reader: reader(), asOf, log: () => undefined }),
            ),
          ),
        ).toEqual({ status: "currency_unavailable" });
      });

      test("the cron's rate step against it is db_failed and never throws", async () => {
        const result = await syncReferenceRate({
          db: pgDb,
          fetch: vi.fn(async () => Response.json(VALET)),
          log: { info: () => undefined, warn: () => undefined },
        });
        expect(result).toEqual({
          status: "db_failed",
          latestDate: "2026-10-09",
          latestRateE4: 13900,
          written: 0,
        });
      });

      test("the handler's MTGJson half is unaffected: 200, a run row, referenceRate db_failed", async () => {
        await upsertIdentifierChunk(pgDb, STANDARD_IDENTIFIERS);
        const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
        const fetch = vi.fn(async (input: string | URL | Request) => {
          expect(String(input)).toBe(RATE_URL);
          return Response.json(VALET);
        });
        const handler = createSyncHandler({
          secret: () => SECRET,
          env: () => ({ POSTGRES_PRISMA_URL: db.url }),
          loadDb: async () => pgDb,
          createSource: () => createFixtureSource(fixtureFiles()),
          makeTempDir: () =>
            mkdtemp(path.join(os.tmpdir(), "mox-s29-code-first-")),
          now: () => SYNC_NOW,
          log,
          fetch: fetch as unknown as typeof globalThis.fetch,
        });
        const res = await handler(
          new Request("http://localhost/api/prices/sync-mtgjson", {
            headers: { Authorization: `Bearer ${SECRET}` },
          }),
        );
        const body = await res.json();
        expect(res.status, JSON.stringify(body)).toBe(200);
        expect(body.status).toBe("ok");
        expect(body.referenceRate.status).toBe("db_failed");
        expect(fetch).toHaveBeenCalledTimes(1);
        const runs = await client.query(
          "SELECT status FROM price_sync_runs ORDER BY id",
        );
        expect(runs.rows).toEqual([{ status: "ok" }]);
      });
    });

    describe("after 0003 is deployed onto the same database", () => {
      beforeAll(() => {
        const deployed = prismaCli(["migrate", "deploy"], db.url);
        expect(deployed.status, deployed.output).toBe(0);
        expect(deployed.output).toContain("0003_reference_rates");
      });

      test("an empty table is missing", async () => {
        expect(
          await loadUsableRate({ reader: reader(), asOf: AS_OF, log: vi.fn() }),
        ).toEqual({ status: "unavailable", why: "missing" });
      });

      test("one row 9 days old is stale", async () => {
        await withClient(db.url, (c) =>
          c.query(
            `INSERT INTO reference_rates (series, date, rate_e4, source)
               VALUES ('FXUSDCAD', '2026-10-01', 13950, 'test')`,
          ),
        );
        expect(
          await loadUsableRate({ reader: reader(), asOf: AS_OF, log: vi.fn() }),
        ).toEqual({ status: "unavailable", why: "stale" });
      });

      test("the cron's rate step writes the current rows, and the reader returns the newest", async () => {
        const result = await syncReferenceRate({
          db: pgDb,
          fetch: vi.fn(async () => Response.json(VALET)),
          log: { info: () => undefined, warn: () => undefined },
        });
        expect(result).toEqual({
          status: "ok",
          latestDate: "2026-10-09",
          latestRateE4: 13900,
          written: 2,
        });
        expect(
          await loadUsableRate({ reader: reader(), asOf: AS_OF, log: vi.fn() }),
        ).toEqual({ status: "ok", date: "2026-10-09", rateE4: 13900 });
        // On or before asOf: a later date is not read.
        expect(
          await loadUsableRate({
            reader: reader(),
            asOf: "2026-10-08",
            log: vi.fn(),
          }),
        ).toEqual({ status: "ok", date: "2026-10-08", rateE4: 13912 });
      });

      test("a CAD evaluation now converts: CA$74.99 is 5395 USD cents at 1.3900", async () => {
        const result = await buildEvaluation(
          query("cad"),
          depsWith((asOf) =>
            loadUsableRate({ reader: reader(), asOf, log: () => undefined }),
          ),
        );
        expect(result).toMatchObject({
          status: "ok",
          askingPriceCents: 5395,
          currency: { price: "cad", display: "cad", askingAmountCents: 7499 },
        });
      });
    });
  },
);
