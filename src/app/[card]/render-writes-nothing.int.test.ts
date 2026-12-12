// S5.1 T8's functional half (AC-6; S5.1d8; AGENTS.md Writes, C1.28): no
// render writes a log row. Against a migrated scratch database wired as
// POSTGRES_PRISMA_URL, rendering ResultPage for every kind of URL, awaiting
// ResultPanel for an ok, an insufficient_data, an error and a not_found
// evaluation, and rendering ResultView for each, leaves recommendation_log
// empty: the logger is a client component that posts only after a submit or
// a switch, and the Server Action is never called during a render.
import type { PrismaClient } from "@/generated/prisma/client";
import {
  aRisingDeps,
  ID_A,
  logEvaluationDeps,
  mh2Card,
} from "@/lib/__fixtures__/log-evaluation";
import type { EvaluationDeps } from "@/lib/evaluation/build-evaluation";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { logRowCount, migratedScratch } from "../../../tests/helpers/log-db";
import {
  CI_UNREACHABLE_TEST,
  dropScratchDatabase,
  IN_CI,
  probeScratchServer,
  type ScratchDatabase,
} from "../../../tests/helpers/scratch-db";

const server = await probeScratchServer();

/** Every element in a tree (props.children followed), functions not run. */
function elements(node: ReactNode): ReactElement[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const props = node.props as { children?: ReactNode };
  return [node, ...elements(props.children)];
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
    vi.resetModules();
    const g = globalThis as Record<string, unknown>;
    delete g.prisma;
    delete g.historyPrisma;
    delete g.logPrisma;
    process.env.POSTGRES_PRISMA_URL = db.url;
  });

  afterAll(async () => {
    const g = globalThis as Record<string, PrismaClient | undefined>;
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
    "ResultPage for /Esper%%20Sentinel with %s writes nothing",
    async (_, search) => {
      const { default: ResultPage } = await import("./page");
      const tree = await ResultPage({
        params: Promise.resolve({ card: "Esper%20Sentinel" }),
        searchParams: Promise.resolve(search),
      });
      expect(isValidElement(tree)).toBe(true);
      expect(await logRowCount(db.url)).toBe(0);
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
    "awaiting ResultPanel and rendering ResultView for %s writes nothing",
    async (_, deps, status) => {
      const { ResultPanel } = await import("./result-panel");
      const { ResultView } = await import("./result-view");
      const action = await import("./actions");
      const spy = vi.spyOn(action, "logRecommendation");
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
      const props = (panel as ReactElement<Parameters<typeof ResultView>[0]>)
        .props;
      expect(props.evaluation.status).toBe(status);
      const view = ResultView(props);
      const rendered = elements(view);
      expect(rendered.length).toBeGreaterThan(0);
      if (status === "ok") {
        // The logger is in the tree with the action as a prop, not called.
        const logger = rendered.find(
          (e) => (e.props as { action?: unknown }).action !== undefined,
        );
        expect(logger).toBeDefined();
      }
      expect(spy).not.toHaveBeenCalled();
      expect(await logRowCount(db.url)).toBe(0);
    },
  );
});
