// S5.1 T19 (AC-2, AC-3; S5.1d8): logRecommendationWith with fakes. Input
// that fails the result route's guards is refused before buildEvaluation is
// called; a non-ok evaluation writes nothing; a throwing evaluate is logged
// as evaluation_failed; nothing ever throws to the client.
import { aRisingDeps, ID_A } from "@/lib/__fixtures__/log-evaluation";
import {
  buildEvaluation,
  type Evaluation,
} from "@/lib/evaluation/build-evaluation";
import { describe, expect, test, vi } from "vitest";
import { logRecommendationWith, type LogDeps } from "./log-recommendation";
import type { LogWriteClient, LogWriteTx } from "./write";

const VALID = {
  card: "Esper Sentinel",
  askingPriceCents: 7600,
  finish: "normal",
  finishFromUrl: true,
  printing: ID_A,
} as const;

/** A fake log client that records inserts and answers at once. */
function fakeClient() {
  const created: unknown[] = [];
  const tx: LogWriteTx = {
    $executeRaw: async () => 1,
    recommendationLog: {
      count: async () => 0,
      create: async ({ data }) => {
        created.push(data);
        return { id: "c".repeat(24) };
      },
    },
  };
  const client: LogWriteClient = { $transaction: (fn) => fn(tx) };
  return { client, created };
}

function deps(
  evaluate: LogDeps["evaluate"] = buildEvaluation,
): LogDeps & { log: ReturnType<typeof vi.fn>; created: unknown[] } {
  const { client, created } = fakeClient();
  const log = vi.fn();
  return {
    evaluate: vi.fn(evaluate) as unknown as LogDeps["evaluate"],
    evaluation: aRisingDeps(),
    write: {
      client: async () => client,
      detach: () => undefined,
      breakerState: { warned: false },
    },
    log,
    created,
  };
}

describe("logRecommendationWith (T19)", () => {
  test("a valid request writes one row and answers its id", async () => {
    const d = deps();
    expect(await logRecommendationWith(VALID, d)).toEqual({
      rowId: "c".repeat(24),
    });
    expect(d.created).toHaveLength(1);
    expect(d.created[0]).toMatchObject({ kind: "fair", rawKind: "fair" });
  });

  test.each<[string, unknown]>([
    ["card empty", { ...VALID, card: "" }],
    ["card .", { ...VALID, card: "." }],
    ["card of 142 code points", { ...VALID, card: "Æ".repeat(142) }],
    ["card not a string", { ...VALID, card: 7 }],
    ["askingPriceCents 0", { ...VALID, askingPriceCents: 0 }],
    ["askingPriceCents -1", { ...VALID, askingPriceCents: -1 }],
    ["askingPriceCents 1.5", { ...VALID, askingPriceCents: 1.5 }],
    ["askingPriceCents NaN", { ...VALID, askingPriceCents: Number.NaN }],
    ["askingPriceCents 10000001", { ...VALID, askingPriceCents: 10_000_001 }],
    ["askingPriceCents a string", { ...VALID, askingPriceCents: "7600" }],
    ["finish etched", { ...VALID, finish: "etched" }],
    ["finish Foil", { ...VALID, finish: "Foil" }],
    ["finishFromUrl missing", { ...VALID, finishFromUrl: undefined }],
    ["printing abc", { ...VALID, printing: "abc" }],
    ["printing a UUID with braces", { ...VALID, printing: `{${ID_A}}` }],
    ["printing upper-case", { ...VALID, printing: ID_A.toUpperCase() }],
    ["a non-object request", "Esper Sentinel"],
    ["null", null],
  ])(
    "%s: refused before buildEvaluation, { rowId: null }",
    async (_, request) => {
      const d = deps();
      expect(await logRecommendationWith(request, d)).toEqual({ rowId: null });
      expect(d.evaluate).not.toHaveBeenCalled();
      expect(d.created).toEqual([]);
    },
  );

  test("the boundary values pass: 1 cent, 10000000 cents, 141 code points, a null printing", async () => {
    for (const request of [
      { ...VALID, askingPriceCents: 1 },
      { ...VALID, askingPriceCents: 10_000_000 },
      { ...VALID, card: "Æ".repeat(141) },
      { ...VALID, printing: null },
    ]) {
      const d = deps(async () => ({ status: "not_found" }));
      await logRecommendationWith(request, d);
      expect(d.evaluate).toHaveBeenCalledOnce();
    }
  });

  test.each<Evaluation["status"]>([
    "error",
    "ambiguous",
    "not_found",
    "invalid",
  ])("evaluation %s: nothing written, { rowId: null }", async (status) => {
    const d = deps(async () => ({ status }) as Evaluation);
    expect(await logRecommendationWith(VALID, d)).toEqual({ rowId: null });
    expect(d.created).toEqual([]);
  });

  test("an evaluate that throws: { rowId: null }, evaluation_failed logged, no throw", async () => {
    const boom = new Error("boom");
    const d = deps(async () => {
      throw boom;
    });
    await expect(logRecommendationWith(VALID, d)).resolves.toEqual({
      rowId: null,
    });
    expect(d.log).toHaveBeenCalledWith("evaluation_failed", boom);
  });

  test("the evaluation is recomputed from the request: a client kind, price or category is never read", async () => {
    const d = deps();
    await logRecommendationWith(
      {
        ...VALID,
        kind: "buy",
        marketPriceCents: 1,
        category: { reservedList: true },
      },
      d,
    );
    expect(d.evaluate).toHaveBeenCalledWith(
      {
        card: "Esper Sentinel",
        askingPriceCents: 7600,
        finish: "normal",
        finishFromUrl: true,
        printing: ID_A,
      },
      d.evaluation,
    );
    expect(d.created[0]).toMatchObject({
      kind: "fair",
      marketPriceCents: 8000,
      category: { reservedList: false },
    });
  });
});
