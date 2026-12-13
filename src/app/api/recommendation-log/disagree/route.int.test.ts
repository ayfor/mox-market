// S5.2 Deviation 6 (Josh 2026-12-13, "go with (a)"): the POST route handler
// end to end on a migrated scratch database wired as POSTGRES_PRISMA_URL,
// with the real disagreeWith and logPrisma. A same-origin JSON POST flips
// exactly the three disagree columns of exactly that row and issues the
// session cookie; a repeat changes nothing; the sixth disagree within an hour
// on one cookie is rate_limited and writes nothing; a refused request (405,
// 403, 415, 413) writes nothing and sets no cookie.
import type { PrismaClient } from "@/generated/prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { withClient } from "../../../../../tests/helpers/local-db";
import { migratedScratch } from "../../../../../tests/helpers/log-db";
import {
  CI_UNREACHABLE_TEST,
  dropScratchDatabase,
  IN_CI,
  probeScratchServer,
  type ScratchDatabase,
} from "../../../../../tests/helpers/scratch-db";

const server = await probeScratchServer();

const URL_ = "http://localhost:3196/api/recommendation-log/disagree";
const rowId = (n: number) => "r" + String(n).padStart(23, "0");

describe.runIf(IN_CI && !server.reachable)(
  "the disagree route on a database (CI without a database)",
  () => {
    test(CI_UNREACHABLE_TEST, () => {
      expect.fail("local Postgres unreachable in CI");
    });
  },
);

describe.skipIf(!server.reachable)(
  "the disagree route on a database (Deviation 6)",
  () => {
    const serverUrl = server.url!;
    const saved = process.env.POSTGRES_PRISMA_URL;
    let db: ScratchDatabase;
    let route: typeof import("./route");

    const seed = (n: number) =>
      withClient(db.url, (c) =>
        c.query(
          `INSERT INTO recommendation_log
             (id, card_id, set_code, finish, asking_price_cents, kind,
              confidence, params_version, raw_kind)
           VALUES ($1, 'card', 'mh2', 'normal', 7499, 'fair', 'high', 'v', 'fair')`,
          [rowId(n)],
        ),
      );
    const row = (n: number) =>
      withClient(db.url, async (c) => {
        const { rows } = await c.query(
          `SELECT * FROM recommendation_log WHERE id = $1`,
          [rowId(n)],
        );
        return rows[0];
      });
    const disagreedCount = () =>
      withClient(db.url, async (c) => {
        const { rows } = await c.query(
          `SELECT count(*)::int AS n FROM recommendation_log WHERE disagreed`,
        );
        return rows[0].n as number;
      });

    function post(
      body: unknown,
      {
        cookie,
        headers = {},
      }: { cookie?: string; headers?: Record<string, string> } = {},
    ) {
      return new NextRequest(URL_, {
        method: "POST",
        headers: {
          host: "localhost:3196",
          origin: "http://localhost:3196",
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
          ...(cookie ? { cookie } : {}),
          ...headers,
        },
        body: typeof body === "string" ? body : JSON.stringify(body),
      });
    }

    beforeAll(async () => {
      db = await migratedScratch(serverUrl, "mox_s52_route");
      for (let n = 1; n <= 9; n++) await seed(n);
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
      if (db) await dropScratchDatabase(serverUrl, db.name);
    });

    test("refused requests write nothing and set no cookie", async () => {
      const body = { rowId: rowId(1), reason: "x" };
      const refused = [
        await route.GET(),
        await route.POST(
          post(body, { headers: { origin: "https://evil.example" } }),
        ),
        await route.POST(
          post(body, { headers: { "content-type": "text/plain" } }),
        ),
        await route.POST(post({ rowId: rowId(1), reason: "a".repeat(5000) })),
      ];
      expect(refused.map((r) => r.status)).toEqual([405, 403, 415, 413]);
      for (const r of refused) expect(r.headers.get("set-cookie")).toBeNull();
      expect(await disagreedCount()).toBe(0);
    });

    test("a first disagree flips exactly that row's three columns and issues the cookie; a repeat changes nothing", async () => {
      const before = await row(1);
      const res = await route.POST(
        post({ rowId: rowId(1), reason: "<b>x</b><script>alert(1)</script>" }),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toStrictEqual({ status: "ok" });
      const cookie = res.cookies.get("mm_session");
      expect(cookie?.httpOnly).toBe(true);
      const after = await row(1);
      expect(after.disagreed).toBe(true);
      expect(after.disagreed_at).toBeInstanceOf(Date);
      expect(after.disagree_reason).toBe("x");
      // Every other column is as it was.
      const DISAGREE_COLUMNS = ["disagreed", "disagreed_at", "disagree_reason"];
      const others = (r: Record<string, unknown>) =>
        Object.fromEntries(
          Object.entries(r).filter(([k]) => !DISAGREE_COLUMNS.includes(k)),
        );
      expect(Object.keys(others(after))).toHaveLength(14);
      expect(others(after)).toEqual(others(before));
      expect(await disagreedCount()).toBe(1);

      const again = await route.POST(
        post(
          { rowId: rowId(1), reason: "other" },
          { cookie: `mm_session=${cookie!.value}` },
        ),
      );
      expect(await again.json()).toStrictEqual({ status: "ok" });
      expect(again.headers.get("set-cookie")).toBeNull();
      expect(await row(1)).toEqual(after);
    });

    test("a 250-character reason is stored at 200", async () => {
      const res = await route.POST(
        post({ rowId: rowId(2), reason: "c".repeat(250) }),
      );
      expect(await res.json()).toStrictEqual({ status: "ok" });
      expect((await row(2)).disagree_reason).toBe("c".repeat(200));
    });

    test("five disagrees an hour on one cookie; the sixth is rate_limited and writes nothing", async () => {
      const first = await route.POST(post({ rowId: rowId(3), reason: "" }));
      const cookie = `mm_session=${first.cookies.get("mm_session")!.value}`;
      const answers = [(await first.json()).status];
      for (let n = 4; n <= 8; n++) {
        const res = await route.POST(
          post({ rowId: rowId(n), reason: "" }, { cookie }),
        );
        answers.push((await res.json()).status);
      }
      expect(answers).toEqual(["ok", "ok", "ok", "ok", "ok", "rate_limited"]);
      const sixth = await row(8);
      expect(sixth.disagreed).toBe(false);
      expect(sixth.disagreed_at).toBeNull();
      expect(sixth.disagree_reason).toBeNull();
    });

    test("an unknown id answers not_found and writes nothing", async () => {
      const before = await disagreedCount();
      const res = await route.POST(
        post({ rowId: "a" + "0".repeat(23), reason: "" }),
      );
      expect(await res.json()).toStrictEqual({ status: "not_found" });
      expect(await disagreedCount()).toBe(before);
      expect((await row(9)).disagreed).toBe(false);
    });
  },
);
