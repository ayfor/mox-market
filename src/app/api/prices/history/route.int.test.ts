// S0.4 T9 (AC-5; Deviation 1): the real GET /api/prices/history handler on
// a database at 0004_rls_legacy_tables, with POSTGRES_PRISMA_URL connecting
// as a login role that owns the database and is neither a superuser nor
// BYPASSRLS. price_snapshots now has row level security on with no policy;
// the owner is not subject to it, so the route still returns the rows. Had
// the app connected as a non-owner, every history array would be empty.
// Unreachable server: fails when CI=true, skips with a warning otherwise.
import type { PrismaClient } from "@/generated/prisma/client";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { withClient } from "../../../../../tests/helpers/local-db";
import {
  ownerScratch,
  type OwnerScratch,
} from "../../../../../tests/helpers/owner-db";
import {
  CI_UNREACHABLE_TEST,
  IN_CI,
  probeScratchServer,
} from "../../../../../tests/helpers/scratch-db";

const server = await probeScratchServer();

const BASE = "http://localhost:3196/api/prices/history";
const DAY_MS = 24 * 60 * 60 * 1000;

describe.runIf(IN_CI && !server.reachable)(
  "the price history route on a database (CI without a database)",
  () => {
    test(CI_UNREACHABLE_TEST, () => {
      expect.fail("local Postgres unreachable in CI");
    });
  },
);

describe.skipIf(!server.reachable)(
  "GET /api/prices/history on a 0004 database as the non-superuser owner (T9)",
  () => {
    const serverUrl = server.url!;
    const saved = process.env.POSTGRES_PRISMA_URL;
    let db: OwnerScratch;
    let route: typeof import("./route");
    // Millisecond precision, as TIMESTAMP(3) stores it.
    const newer = new Date(Date.now() - 2 * DAY_MS);
    const older = new Date(Date.now() - 40 * DAY_MS);

    beforeAll(async () => {
      db = await ownerScratch(serverUrl, "mox_s04_route");
      await withClient(db.url, async (c) => {
        await c.query(
          `INSERT INTO tracked_cards (id, name, "set", set_name, collector_number)
             VALUES ('tc1', 'Esper Sentinel', 'mh2', 'Modern Horizons 2', '12')`,
        );
        await c.query(
          `INSERT INTO price_snapshots (id, card_id, "timestamp", usd, usd_foil, eur, eur_foil, tix)
             VALUES ('ps-new', 'tc1', $1, 74.99, 120.5, NULL, NULL, NULL),
                    ('ps-old', 'tc1', $2, 50, 90, NULL, NULL, NULL)`,
          // UTC text: the column is timestamp without time zone, read as UTC.
          [newer.toISOString(), older.toISOString()],
        );
        const { rows } = await c.query(
          `SELECT relrowsecurity FROM pg_class WHERE relname = 'price_snapshots'`,
        );
        expect(rows).toEqual([{ relrowsecurity: true }]);
      });
      vi.resetModules();
      const g = globalThis as Record<string, unknown>;
      delete g.prisma;
      delete g.historyPrisma;
      delete g.logPrisma;
      process.env.POSTGRES_PRISMA_URL = db.url;
      route = await import("./route");
    });

    afterAll(async () => {
      const g = globalThis as unknown as Record<
        string,
        PrismaClient | undefined
      >;
      for (const key of ["prisma", "historyPrisma", "logPrisma"]) {
        await g[key]?.$disconnect().catch(() => undefined);
        delete g[key];
      }
      if (saved === undefined) delete process.env.POSTGRES_PRISMA_URL;
      else process.env.POSTGRES_PRISMA_URL = saved;
      vi.resetModules();
      await db?.drop();
    });

    test("?cardIds=tc1,missing&days=30 → 200 with the recent snapshot only, and an empty array for the unknown id", async () => {
      const response = await route.GET(
        new Request(`${BASE}?cardIds=tc1,missing&days=30`),
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        history: {
          tc1: [
            {
              timestamp: newer.toISOString(),
              usd: 74.99,
              usd_foil: 120.5,
              eur: null,
              eur_foil: null,
              tix: null,
            },
          ],
          missing: [],
        },
        days: 30,
        cardCount: 2,
      });
    });

    test("?cardIds= → 400 cardIds parameter required", async () => {
      const response = await route.GET(new Request(`${BASE}?cardIds=`));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: "cardIds parameter required",
      });
    });
  },
);
