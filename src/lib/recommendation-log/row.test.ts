// S5.1 T4 (AC-2, AC-8; F3 AC-4/AC-6; F4 AC-4/AC-5; S5.1d6, S5.1d7): logRowOf
// maps one ok evaluation to F5's row, purely. The evaluations come from
// buildEvaluation over fake Scryfall cards and F1's A-rising history, through
// the real engine and classifier.
import {
  aRisingDeps,
  ID_A,
  logEvaluationDeps,
  mh2Card,
} from "@/lib/__fixtures__/log-evaluation";
import {
  buildEvaluation,
  type Evaluation,
  type EvaluationQuery,
} from "@/lib/evaluation/build-evaluation";
import { PARAMS_VERSION } from "@/lib/recommendation/params";
import { describe, expect, test } from "vitest";
import { logRowOf } from "./row";

type Ok = Extract<Evaluation, { status: "ok" }>;

const query = (
  askingPriceCents: number,
  finish: EvaluationQuery["finish"] = "normal",
): EvaluationQuery => ({
  card: "Esper Sentinel",
  askingPriceCents,
  finish,
  finishFromUrl: true,
  printing: ID_A,
});

async function ok(
  q: EvaluationQuery,
  deps: Parameters<typeof buildEvaluation>[1],
): Promise<Ok> {
  const evaluation = await buildEvaluation(q, deps);
  if (evaluation.status !== "ok") throw new Error(evaluation.status);
  return evaluation;
}

describe("logRowOf (T4)", () => {
  test("(a) A-rising: exactly F5's row, Tier 2's buy logged dark as adjustedKind", async () => {
    const evaluation = await ok(query(7600), aRisingDeps());
    const row = logRowOf(evaluation, { askingPriceCents: 7600 });
    expect(row).toStrictEqual({
      cardId: ID_A,
      setCode: "mh2",
      finish: "normal",
      appliedFinish: "normal",
      askingPriceCents: 7600,
      marketPriceCents: 8000,
      kind: "fair",
      confidence: "high",
      rawKind: "fair",
      adjustedKind: "buy",
      paramsVersion: "d722f7b5",
      // Pinned, not read back from the evaluation (PR #28 review S51-TC-4).
      category: {
        reservedList: false,
        age: "modern-era",
        popularity: "unranked",
        formatProfile: "casual",
        digital: false,
      },
    });
    for (const absent of ["id", "createdAt", "disagreed", "disagreedAt"]) {
      expect(row).not.toHaveProperty(absent);
    }
  });

  test("(b) a price but no history: insufficient_data keeps the applied price", async () => {
    const deps = logEvaluationDeps([mh2Card("19.99")]);
    const row = logRowOf(await ok(query(2499), deps), {
      askingPriceCents: 2499,
    });
    expect(row).toMatchObject({
      marketPriceCents: 1999,
      appliedFinish: "normal",
      kind: "insufficient_data",
      confidence: "low",
      rawKind: "insufficient_data",
      adjustedKind: null,
    });
  });

  test("(c) no usd and no usd_foil: market price and applied finish are both null", async () => {
    const deps = logEvaluationDeps([mh2Card(null, null)]);
    const row = logRowOf(await ok(query(2499), deps), {
      askingPriceCents: 2499,
    });
    expect(row).toMatchObject({
      marketPriceCents: null,
      appliedFinish: null,
      kind: "insufficient_data",
      adjustedKind: null,
    });
  });

  test("(d) foil asked of a normal-only price: the C1.21 fallback is logged", async () => {
    const deps = logEvaluationDeps([mh2Card("19.99", null)]);
    const row = logRowOf(await ok(query(2499, "foil"), deps), {
      askingPriceCents: 2499,
    });
    expect(row).toMatchObject({
      finish: "foil",
      appliedFinish: "normal",
      marketPriceCents: 1999,
    });
  });

  test("(e) a card with none of F4's five fields logs DEFAULT_CARD_CATEGORY explicitly", async () => {
    const bare: Record<string, unknown> = { ...mh2Card("19.99") };
    for (const field of [
      "reserved",
      "released_at",
      "edhrec_rank",
      "legalities",
      "digital",
    ]) {
      delete bare[field];
    }
    const row = logRowOf(
      await ok(query(2499), logEvaluationDeps([bare as never])),
      { askingPriceCents: 2499 },
    );
    expect(row.category).toStrictEqual({
      reservedList: false,
      age: "unknown",
      popularity: "unranked",
      formatProfile: "casual",
      digital: false,
    });
  });

  test("(f) with Tier 2 served, A-rising logs kind buy, rawKind fair and adjustedKind null", async () => {
    const evaluation = await ok(query(7600), aRisingDeps());
    const row = logRowOf(
      evaluation,
      { askingPriceCents: 7600 },
      { tier2Enabled: true },
    );
    expect(row).toMatchObject({
      kind: "buy",
      rawKind: "fair",
      adjustedKind: null,
    });
  });

  test("(g) every row is stamped with PARAMS_VERSION", async () => {
    const rows = [
      logRowOf(await ok(query(7600), aRisingDeps()), {
        askingPriceCents: 7600,
      }),
      logRowOf(await ok(query(2499), logEvaluationDeps([mh2Card(null)])), {
        askingPriceCents: 2499,
      }),
    ];
    expect(PARAMS_VERSION).toBe("d722f7b5");
    for (const row of rows) expect(row.paramsVersion).toBe(PARAMS_VERSION);
  });
});
