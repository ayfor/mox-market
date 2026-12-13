// S5.1 T5 (AC-2, AC-5; S5.1d8) and T11's integration half (AC-9): the happy
// path on a scratch database. logRecommendationWith recomputes A-rising
// through the real engine and writes one row through a logPrisma-shaped
// client; a second identical call writes a second row (F5 W1 step 2); a
// switch's request writes its own row.
import type { PrismaClient } from "@/generated/prisma/client";
import { aRisingDeps, ID_A } from "@/lib/__fixtures__/log-evaluation";
import { buildEvaluation } from "@/lib/evaluation/build-evaluation";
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
import { logRecommendationWith, type LogDeps } from "./log-recommendation";

const server = await probeScratchServer();
const CUID2 = /^[a-z][a-z0-9]{23}$/;

describe.runIf(IN_CI && !server.reachable)(
  "logRecommendationWith (CI without a database)",
  () => {
    test(CI_UNREACHABLE_TEST, () => {
      expect.fail("local Postgres unreachable in CI");
    });
  },
);

describe.skipIf(!server.reachable)(
  "logRecommendationWith on a scratch database (T5, T11)",
  () => {
    const serverUrl = server.url!;
    let db: ScratchDatabase;
    let client: PrismaClient;

    const deps = (): LogDeps => ({
      evaluate: buildEvaluation,
      evaluation: aRisingDeps(),
      write: {
        client: asLogClient(client),
        now: () => new Date(),
        detach: vi.fn(),
        breakerState: { warned: false },
      },
      log: vi.fn(),
    });

    beforeAll(async () => {
      db = await migratedScratch(serverUrl, "mox_s51_log");
      client = logClientFor(db.url);
      // Warm the pool, so the 300 ms budget measures the write, not a connect.
      await client.recommendationLog.count();
    });

    afterAll(async () => {
      await client?.$disconnect().catch(() => undefined);
      if (db) await dropScratchDatabase(serverUrl, db.name);
    });

    const rows = () =>
      withClient(db.url, async (c) => {
        const result = await c.query(
          `SELECT *, abs(extract(epoch FROM created_at - (now() AT TIME ZONE 'UTC'))) AS age_s
             FROM recommendation_log ORDER BY created_at, id`,
        );
        return result.rows;
      });

    test("one call writes one row whose id is the returned cuid2 and whose columns are T4(a)'s", async () => {
      const result = await logRecommendationWith(
        {
          card: "Esper Sentinel",
          askingPriceCents: 7600,
          finish: "normal",
          finishFromUrl: true,
          printing: ID_A,
        },
        deps(),
      );
      expect(result.rowId).toMatch(CUID2);
      const all = await rows();
      expect(all).toHaveLength(1);
      const [row] = all;
      expect(row).toMatchObject({
        id: result.rowId,
        card_id: ID_A,
        set_code: "mh2",
        finish: "normal",
        applied_finish: "normal",
        asking_price_cents: 7600,
        market_price_cents: 8000,
        kind: "fair",
        confidence: "high",
        params_version: "d722f7b5",
        raw_kind: "fair",
        adjusted_kind: "buy",
        disagreed: false,
        disagreed_at: null,
        disagree_reason: null,
      });
      // S4.1d12 / F4 AC-5's database half, pinned (PR #28 review S51-TC-4).
      expect(row.category).toStrictEqual({
        reservedList: false,
        age: "modern-era",
        popularity: "unranked",
        formatProfile: "casual",
        digital: false,
      });
      expect(Number(row.age_s)).toBeLessThan(2);
    });

    test("a second identical call writes a second row (F5 W1 step 2)", async () => {
      const result = await logRecommendationWith(
        {
          card: "Esper Sentinel",
          askingPriceCents: 7600,
          finish: "normal",
          finishFromUrl: true,
          printing: ID_A,
        },
        deps(),
      );
      expect(result.rowId).toMatch(CUID2);
      expect(await rows()).toHaveLength(2);
    });

    test("T11: a switch's request (Foil on mh2 #12 at 74.99) writes one row with finish foil", async () => {
      const result = await logRecommendationWith(
        {
          card: "Esper Sentinel",
          askingPriceCents: 7499,
          finish: "foil",
          finishFromUrl: true,
          printing: ID_A,
        },
        deps(),
      );
      expect(result.rowId).toMatch(CUID2);
      const row = (await rows()).find((r) => r.id === result.rowId);
      expect(row).toMatchObject({
        finish: "foil",
        asking_price_cents: 7499,
        card_id: ID_A,
      });
      expect(await rows()).toHaveLength(3);
    });
  },
);
