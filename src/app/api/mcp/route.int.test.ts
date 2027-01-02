// S12.1 T21 (AC-8, AC-3): /api/mcp against a real database writes nothing.
// A migrated scratch database (local only, as render-writes-nothing) holds
// 30 days of mh2 #12 normal at 5917 and one CAD rate; Scryfall is the Esper
// fixtures; MCP_ENABLED=1. BUY, CAD, INSUFFICIENT (another printing) and
// find_printings go through POST; every table's row count, and the seeded
// rows, are the same afterwards, and BUY's market price comes from the real
// reader.
import type { PrismaClient } from "@/generated/prisma/client";
import {
  ESPER_SENTINEL_PRINTS,
  MH2_12_ID,
  scryfallCard,
} from "@/lib/__fixtures__/esper-sentinel-prints";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { withClient } from "../../../../tests/helpers/local-db";
import { migratedScratch } from "../../../../tests/helpers/log-db";
import {
  CI_UNREACHABLE_TEST,
  dropScratchDatabase,
  IN_CI,
  probeScratchServer,
  type ScratchDatabase,
} from "../../../../tests/helpers/scratch-db";
import { modernCall, readToolResult } from "../../../lib/mcp/__fixtures__/wire";

const server = await probeScratchServer();

vi.mock("@/lib/scryfall", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/scryfall")>();
  return {
    ...actual,
    getCardByName: vi.fn(async () => scryfallCard()),
    getAllPrintings: vi.fn(async () => [...ESPER_SENTINEL_PRINTS]),
  };
});

const TABLES = [
  "recommendation_log",
  "price_history",
  "price_sync_runs",
  "reference_rates",
  "mtgjson_identifiers",
] as const;

const DAY = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

async function seed(url: string): Promise<void> {
  const today = Date.parse(isoDay(Date.now()));
  await withClient(url, async (c) => {
    for (let d = 1; d <= 30; d++) {
      await c.query(
        `INSERT INTO price_history (scryfall_id, finish, date, price_cents)
         VALUES ($1, 'normal', $2::date, 5917)`,
        [MH2_12_ID, isoDay(today - d * DAY)],
      );
    }
    await c.query(
      `INSERT INTO price_sync_runs (trigger, status, finished_at, source_date)
       VALUES ('cron', 'ok', now(), $1::date)`,
      [isoDay(today - DAY)],
    );
    await c.query(
      `INSERT INTO reference_rates (series, date, rate_e4, source)
       VALUES ('FXUSDCAD', $1::date, 14371, 'test')`,
      [isoDay(today - DAY)],
    );
  });
}

/** Each table's row count, and the seeded rows as text. */
const snapshot = (url: string) =>
  withClient(url, async (c) => {
    const counts: Record<string, number> = {};
    for (const table of TABLES) {
      const { rows } = await c.query(`SELECT count(*)::int AS n FROM ${table}`);
      counts[table] = rows[0].n;
    }
    const history = await c.query(
      `SELECT scryfall_id, finish, date::text, price_cents, synced_at::text
         FROM price_history ORDER BY date`,
    );
    const runs = await c.query(`SELECT * FROM price_sync_runs ORDER BY id`);
    const rates = await c.query(
      `SELECT series, date::text, rate_e4, source, fetched_at::text FROM reference_rates`,
    );
    return JSON.stringify({
      counts,
      history: history.rows,
      runs: runs.rows,
      rates: rates.rows,
    });
  });

describe.runIf(IN_CI && !server.reachable)(
  "/api/mcp writes nothing (CI without a database)",
  () => {
    test(CI_UNREACHABLE_TEST, () => {
      expect.fail("local Postgres unreachable in CI");
    });
  },
);

describe.skipIf(!server.reachable)(
  "/api/mcp writes nothing (T21, AC-8)",
  () => {
    const serverUrl = server.url!;
    const saved = {
      url: process.env.POSTGRES_PRISMA_URL,
      enabled: process.env.MCP_ENABLED,
    };
    let db: ScratchDatabase;
    let POST: (request: Request) => Promise<Response>;

    beforeAll(async () => {
      db = await migratedScratch(serverUrl, "mox_s121_mcp");
      await seed(db.url);
      vi.resetModules();
      const g = globalThis as Record<string, unknown>;
      delete g.prisma;
      delete g.historyPrisma;
      delete g.logPrisma;
      process.env.POSTGRES_PRISMA_URL = db.url;
      process.env.MCP_ENABLED = "1";
      ({ POST } = await import("./route"));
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
      if (saved.url === undefined) delete process.env.POSTGRES_PRISMA_URL;
      else process.env.POSTGRES_PRISMA_URL = saved.url;
      if (saved.enabled === undefined) delete process.env.MCP_ENABLED;
      else process.env.MCP_ENABLED = saved.enabled;
      vi.resetModules();
      if (db) await dropScratchDatabase(serverUrl, db.name);
    });

    test("BUY, CAD, INSUFFICIENT and find_printings leave every table as it was", async () => {
      const before = await snapshot(db.url);
      expect(JSON.parse(before).counts).toMatchObject({
        price_history: 30,
        price_sync_runs: 1,
        reference_rates: 1,
        recommendation_log: 0,
      });

      const call = async (tool: string, args: Record<string, unknown>) => {
        const response = await POST(modernCall(tool, args));
        expect(response.status).toBe(200);
        expect(response.headers.get("set-cookie")).toBeNull();
        return readToolResult(response);
      };

      const buy = await call("evaluate_price", {
        card: "Esper Sentinel",
        price: 54,
      });
      expect(buy.isError).toBeFalsy();
      expect(buy.structuredContent).toMatchObject({
        recommendation: "buy",
        marketPriceCents: 5917,
        history: { snapshotCount: 30 },
      });

      const cad = await call("evaluate_price", {
        card: "Esper Sentinel",
        price: 77.6,
        currency: "cad",
      });
      expect(cad.isError).toBeFalsy();
      expect(cad.structuredContent).toMatchObject({
        currency: "cad",
        askingAmountCents: 7760,
        askingPriceCents: 5400,
      });

      const other = ESPER_SENTINEL_PRINTS.find((p) => p.id !== MH2_12_ID)!;
      const insufficient = await call("evaluate_price", {
        card: "Esper Sentinel",
        price: 54,
        printing: other.id,
      });
      expect(insufficient.isError).toBeFalsy();
      expect(insufficient.structuredContent).toMatchObject({
        recommendation: "insufficient_data",
      });

      const printings = await call("find_printings", {
        card: "Esper Sentinel",
      });
      expect(printings.isError).toBeFalsy();

      expect(await snapshot(db.url)).toBe(before);
    });
  },
);
