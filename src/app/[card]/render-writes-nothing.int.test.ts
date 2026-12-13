// S5.1 T8's functional half (AC-6; S5.1d8; AGENTS.md Writes, C1.28): no
// render writes a log row. Against a migrated scratch database wired as
// POSTGRES_PRISMA_URL, rendering ResultPage for every kind of URL, awaiting
// ResultPanel for an ok, an insufficient_data, an error and a not_found
// evaluation, and rendering ResultView for each, leaves recommendation_log
// empty: the logger is a client component that posts only after a submit or
// a switch, and the Server Action is never called during a render.
//
// PR #28 review S51-TC-1: every tree is rendered in full, as Next's server
// render does: async server components are awaited (ResultPage's
// ResultPanel included, with fixture deps instead of Scryfall), then
// react-dom/server renders the rest, so OkView, the logger and every client
// component's render body run. Effects never run on the server.
//
// S5.2 T12: the same renders disagree with nothing and set no cookie: no row
// has disagreed set, nothing is fetched (the disagree route is posted only
// from a click, Deviation 6), and the mocked
// cookie store's set() is never called. One seeded, undisagreed row stays
// exactly as it was (PR #34 review, S52-IAC-7).
import type { PrismaClient } from "@/generated/prisma/client";
import {
  aRisingDeps,
  ID_A,
  logEvaluationDeps,
  mh2Card,
} from "@/lib/__fixtures__/log-evaluation";
import type { EvaluationDeps } from "@/lib/evaluation/build-evaluation";
import {
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { withClient } from "../../../tests/helpers/local-db";
import { logRowCount, migratedScratch } from "../../../tests/helpers/log-db";
import {
  CI_UNREACHABLE_TEST,
  dropScratchDatabase,
  IN_CI,
  probeScratchServer,
  type ScratchDatabase,
} from "../../../tests/helpers/scratch-db";

const server = await probeScratchServer();

// S5.2 T12: a render must never issue the session cookie.
const cookieSet = vi.hoisted(() => vi.fn());
// S2.9 T22: the CAD case sends the preference cookie mm_currency=cad.
const cookieValue = vi.hoisted(() => ({
  current: undefined as string | undefined,
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookieValue.current === undefined
        ? undefined
        : { name, value: cookieValue.current },
    set: cookieSet,
  }),
}));

// PR #34 review (S52-IAC-7): a count of disagreed rows is 0 by construction
// when renders write no rows, so one undisagreed row is seeded first and
// must come through every render untouched.
const SEEDED_ROW = "s5" + "2".repeat(22);

async function seedRow(url: string): Promise<void> {
  await withClient(url, (c) =>
    c.query(
      `INSERT INTO recommendation_log
         (id, card_id, set_code, finish, asking_price_cents, kind, confidence,
          params_version, raw_kind)
       VALUES ($1, 'card', 'mh2', 'normal', 7499, 'fair', 'high', 'v', 'fair')`,
      [SEEDED_ROW],
    ),
  );
}

/** The seeded row's disagree columns. */
const seededDisagree = (url: string) =>
  withClient(url, async (c) => {
    const { rows } = await c.query(
      `SELECT disagreed, disagreed_at, disagree_reason
         FROM recommendation_log WHERE id = $1`,
      [SEEDED_ROW],
    );
    return rows[0];
  });

const UNTOUCHED = {
  disagreed: false,
  disagreed_at: null,
  disagree_reason: null,
};

// The client components' router (no app router is mounted in a test).
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
  }),
  usePathname: () => "/Esper%20Sentinel",
  useSearchParams: () => new URLSearchParams(),
}));

type AnyComponent = (props: object) => ReactNode | Promise<ReactNode>;
const isAsync = (type: unknown): type is AnyComponent =>
  typeof type === "function" && type.constructor.name === "AsyncFunction";

/**
 * The tree with every async server component replaced by what it renders,
 * recursively; `props` may override an async component's props (fixture
 * deps for ResultPanel). Synchronous components are left for react-dom.
 */
async function resolveAsync(
  node: ReactNode,
  props: (type: AnyComponent, given: object) => object = (_, given) => given,
): Promise<ReactNode> {
  if (Array.isArray(node)) {
    return Promise.all(node.map((child) => resolveAsync(child, props)));
  }
  if (!isValidElement(node)) return node;
  if (isAsync(node.type)) {
    const given = node.props as object;
    return resolveAsync(await node.type(props(node.type, given)), props);
  }
  const { children } = node.props as { children?: ReactNode };
  if (children === undefined) return node;
  return cloneElement(node, undefined, await resolveAsync(children, props));
}

/** Server-renders `node` in full, as HTML. */
async function renderFully(
  node: ReactNode,
  props?: (type: AnyComponent, given: object) => object,
): Promise<string> {
  const { renderToString } = await import("react-dom/server");
  return renderToString(await resolveAsync(node, props));
}

describe.runIf(IN_CI && !server.reachable)(
  "renders write nothing (CI without a database)",
  () => {
    test(CI_UNREACHABLE_TEST, () => {
      expect.fail("local Postgres unreachable in CI");
    });
  },
);

describe.skipIf(!server.reachable)("renders write nothing (T8, AC-6)", () => {
  const serverUrl = server.url!;
  const saved = process.env.POSTGRES_PRISMA_URL;
  let db: ScratchDatabase;

  beforeAll(async () => {
    db = await migratedScratch(serverUrl, "mox_s51_rnd");
    await seedRow(db.url);
    vi.resetModules();
    const g = globalThis as Record<string, unknown>;
    delete g.prisma;
    delete g.historyPrisma;
    delete g.logPrisma;
    process.env.POSTGRES_PRISMA_URL = db.url;
  });

  afterAll(async () => {
    const g = globalThis as unknown as Record<string, PrismaClient | undefined>;
    for (const key of ["prisma", "historyPrisma", "logPrisma"]) {
      await g[key]?.$disconnect().catch(() => undefined);
      delete g[key];
    }
    if (saved === undefined) delete process.env.POSTGRES_PRISMA_URL;
    else process.env.POSTGRES_PRISMA_URL = saved;
    vi.resetModules();
    if (db) await dropScratchDatabase(serverUrl, db.name);
  });

  test.each<[string, Record<string, string>]>([
    ["no params", {}],
    ["a blank price", { price: "" }],
    ["price=abc", { price: "abc" }],
    ["price=74.99", { price: "74.99" }],
    [
      "price=74.99&finish=foil&printing=ID_A",
      { price: "74.99", finish: "foil", printing: ID_A },
    ],
  ])(
    "ResultPage for /Esper%%20Sentinel with %s, rendered in full with its panel, writes nothing",
    async (_, search) => {
      const { default: ResultPage } = await import("./page");
      const { ResultPanel } = await import("./result-panel");
      const action = await import("./actions");
      const spy = vi.spyOn(action, "logRecommendation");
      const disagreeSpy = vi.spyOn(globalThis, "fetch");
      const panels: unknown[] = [];
      const html = await renderFully(
        await ResultPage({
          params: Promise.resolve({ card: "Esper%20Sentinel" }),
          searchParams: Promise.resolve(search),
        }),
        (type, given) => {
          if (type !== (ResultPanel as unknown)) return given;
          panels.push(given);
          return { ...given, deps: aRisingDeps() };
        },
      );
      // A price renders the panel, OkView included; none renders the form only.
      const priced = search.price === "74.99";
      expect(panels).toHaveLength(priced ? 1 : 0);
      expect(html.includes('data-status="ok"')).toBe(priced);
      expect(spy).not.toHaveBeenCalled();
      expect(await logRowCount(db.url)).toBe(1);
      // No render posts to the disagree route (S5.2 Deviation 6).
      expect(disagreeSpy).not.toHaveBeenCalled();
      disagreeSpy.mockRestore();
      expect(await seededDisagree(db.url)).toEqual(UNTOUCHED);
      expect(cookieSet).not.toHaveBeenCalled();
    },
  );

  // The module graph was reset, so the miss is built from the same copy of
  // @/lib/scryfall that buildEvaluation's instanceof check sees.
  const notFound = async (): Promise<EvaluationDeps> => {
    const { ScryfallApiError } = await import("@/lib/scryfall");
    return {
      ...logEvaluationDeps([mh2Card("19.99")]),
      scryfall: {
        getCardByName: async () => {
          throw new ScryfallApiError(404, "not_found", "No card found");
        },
        getAllPrintings: async () => [],
      },
    };
  };
  const failing = (): EvaluationDeps => ({
    ...logEvaluationDeps([mh2Card("19.99")]),
    scryfall: {
      getCardByName: async () => mh2Card("19.99"),
      getAllPrintings: async () => {
        throw new Error("Scryfall down");
      },
    },
  });

  test.each<[string, () => Promise<EvaluationDeps>, string]>([
    ["ok (A-rising)", async () => aRisingDeps(), "ok"],
    [
      "insufficient_data (the real reader on the empty scratch tables)",
      async () => {
        const { defaultHistoryReader } =
          await import("@/lib/evaluation/history-reader");
        return {
          ...logEvaluationDeps([mh2Card("19.99")]),
          reader: defaultHistoryReader,
        };
      },
      "ok",
    ],
    ["error", async () => failing(), "error"],
    ["not_found", notFound, "not_found"],
  ])(
    "ResultPanel for %s, rendered in full, writes nothing",
    async (_, deps, status) => {
      const { ResultPanel } = await import("./result-panel");
      const action = await import("./actions");
      const spy = vi.spyOn(action, "logRecommendation");
      const disagreeSpy = vi.spyOn(globalThis, "fetch");
      const panel = await ResultPanel({
        query: {
          card: "Esper Sentinel",
          askingPriceCents: 7600,
          finish: "normal",
          finishFromUrl: true,
          printing: ID_A,
        },
        deps: await deps(),
      });
      const props = (
        panel as ReactElement<
          Parameters<typeof import("./result-view").ResultView>[0]
        >
      ).props;
      expect(props.evaluation.status).toBe(status);
      // Every component below ResultView runs, OkView and the logger included.
      const html = await renderFully(panel);
      expect(html).toContain(`data-status="${status}"`);
      expect(spy).not.toHaveBeenCalled();
      expect(await logRowCount(db.url)).toBe(1);
      // No render posts to the disagree route (S5.2 Deviation 6).
      expect(disagreeSpy).not.toHaveBeenCalled();
      disagreeSpy.mockRestore();
      expect(await seededDisagree(db.url)).toEqual(UNTOUCHED);
      expect(cookieSet).not.toHaveBeenCalled();
    },
  );

  // S2.9 T22: a CAD render (the preference cookie, cur=cad, a stored rate)
  // changes no row in any table, reference_rates included: the rate is read,
  // never written, outside the cron.
  test("ResultPage in CAD, rendered in full with its panel, changes no row in any table", async () => {
    const today = new Date().toISOString().slice(0, 10);
    await withClient(db.url, (c) =>
      c.query(
        `INSERT INTO reference_rates (series, date, rate_e4, source)
           VALUES ('FXUSDCAD', '2026-10-09', 13900, 'test'),
                  ('FXUSDCAD', $1::date, 14371, 'test')
         ON CONFLICT DO NOTHING`,
        [today],
      ),
    );
    /** Every public table's rows as JSON text, by table. */
    const everyRow = () =>
      withClient(db.url, async (c) => {
        const { rows: tables } = await c.query<{ t: string }>(
          `SELECT table_name AS t FROM information_schema.tables
            WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
            ORDER BY 1`,
        );
        const out: Record<string, string[]> = {};
        for (const { t } of tables) {
          const { rows } = await c.query<{ r: string }>(
            `SELECT row_to_json(x)::text AS r FROM "${t}" x ORDER BY 1`,
          );
          out[t] = rows.map((row) => row.r);
        }
        return out;
      });
    const before = await everyRow();
    expect(before.reference_rates).toHaveLength(2);
    cookieValue.current = "cad";
    try {
      const { default: ResultPage } = await import("./page");
      const { ResultPanel } = await import("./result-panel");
      const action = await import("./actions");
      const spy = vi.spyOn(action, "logRecommendation");
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      const panels: { query: { currency?: unknown } }[] = [];
      const html = await renderFully(
        await ResultPage({
          params: Promise.resolve({ card: "Esper%20Sentinel" }),
          searchParams: Promise.resolve({ price: "100", cur: "cad" }),
        }),
        (type, given) => {
          if (type !== (ResultPanel as unknown)) return given;
          const page = given as {
            query: { currency?: unknown };
            deps: EvaluationDeps;
          };
          panels.push(page);
          // Fixture Scryfall and history; the page's own rate dependency.
          return { ...given, deps: { ...aRisingDeps(), rate: page.deps.rate } };
        },
      );
      expect(panels).toHaveLength(1);
      expect(panels[0].query.currency).toEqual({
        price: "cad",
        display: "cad",
      });
      expect(html).toContain('data-status="ok"');
      expect(html).toContain("CA$");
      expect(html).toContain("1 USD = 1.3900 CAD");
      expect(spy).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
      fetchSpy.mockRestore();
      expect(cookieSet).not.toHaveBeenCalled();
      expect(await everyRow()).toEqual(before);
    } finally {
      cookieValue.current = undefined;
    }
  });
});
