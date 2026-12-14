// S6.1's fixtures (Test Manifest): hand-built ok evaluations of Esper
// Sentinel mh2 #12 and #328 as the result panel renders them, a CAD-typed
// one, an insufficient one, and entryFixture(i) for 100 distinct valid
// entries. Test support only: no app code imports it.
import type { Evaluation } from "@/lib/evaluation/build-evaluation";
import type { ListEntry } from "@/lib/list/types";
import type {
  Recommendation,
  RecommendationSignals,
} from "@/lib/recommendation/types";
import { MH2_12_ID, MH2_328_ID, scryfallCard } from "./esper-sentinel-prints";

export { MH2_12_ID, MH2_328_ID };

export type OkEvaluation = Extract<Evaluation, { status: "ok" }>;

export const LIST_NOW = new Date("2026-12-13T12:00:00.000Z");

const SIGNALS: RecommendationSignals = {
  deltaPct: -23.39,
  deltaBp: -2339,
  marketPriceCents: 4360,
  median30dCents: 4360,
  range30dCents: null,
  rangePosition: null,
  slope7dPct: null,
  slope30dPct: null,
  volatility30d: null,
  snapshotCount30d: 30,
  trendDirection: null,
  fallbackNotice: false,
  bandPct: 5,
  wideningFactor: 1,
  buyThresholdPct: -5,
  waitThresholdPct: 5,
  shockAnnotation: null,
  category: null,
};

const RECOMMENDATION: Recommendation = {
  kind: "buy",
  confidence: "high",
  reason: "Fixture reason.",
  signals: SIGNALS,
};

export interface EvaluationOptions {
  printingId?: string;
  collectorNumber?: string;
  askingPriceCents?: number;
  requestedFinish?: "normal" | "foil";
  appliedFinish?: "normal" | "foil" | "etched";
  recommendation?: Partial<Recommendation>;
  signals?: Partial<RecommendationSignals>;
  currency?: OkEvaluation["currency"];
  now?: Date;
}

/** A hand-built ok evaluation; buy, high, mh2 #12 normal at $33.40 by default. */
export function listEvaluation(options: EvaluationOptions = {}): OkEvaluation {
  const printingId = options.printingId ?? MH2_12_ID;
  const printing = scryfallCard({
    id: printingId,
    collector_number: options.collectorNumber ?? "12",
  });
  const requestedFinish = options.requestedFinish ?? "normal";
  const recommendation: Recommendation = {
    ...RECOMMENDATION,
    ...options.recommendation,
    signals: { ...SIGNALS, ...options.signals },
  };
  return {
    status: "ok",
    printing,
    selection: {
      options: [
        {
          id: printingId,
          set: printing.set,
          set_name: printing.set_name,
          collector_number: printing.collector_number,
          finishes: ["normal", "foil"],
        },
      ],
      printingId,
      offeredFinishes: ["normal", "foil"],
    },
    requestedFinish,
    appliedFinish: options.appliedFinish ?? requestedFinish,
    recommendation,
    tiers: { tier1: recommendation, tier2: null },
    latestSnapshotAt: new Date(LIST_NOW.getTime() - 3 * 3_600_000),
    historyUnavailable: false,
    syncStale: false,
    now: options.now ?? LIST_NOW,
    priceHistory: { asOf: "2026-12-13", rows: [] },
    askingPriceCents: options.askingPriceCents ?? 3340,
    currency: options.currency,
  };
}

/** Esper Sentinel mh2 #12, normal, $33.40 typed as USD: buy, high, −2339 bp. */
export const BUY_EVALUATION: OkEvaluation = listEvaluation();

/** The same at mh2 #328. */
export const BUY_EVALUATION_328: OkEvaluation = listEvaluation({
  printingId: MH2_328_ID,
  collectorNumber: "328",
});

/** Typed CA$100.00 (10000 CAD cents), 7299 USD cents at rate 13700: wait. */
export const CAD_EVALUATION: OkEvaluation = listEvaluation({
  askingPriceCents: 7299,
  recommendation: { kind: "wait" },
  signals: { deltaBp: 6741, deltaPct: 67.41 },
  currency: {
    price: "cad",
    display: "cad",
    rate: { rateE4: 13700, date: "2026-12-12" },
    askingAmountCents: 10000,
    rateUnavailable: false,
  },
});

/** Insufficient data: no delta and no market price. */
export const INSUFFICIENT_EVALUATION: OkEvaluation = listEvaluation({
  askingPriceCents: 5000,
  recommendation: { kind: "insufficient_data", confidence: "low" },
  signals: { deltaBp: null, deltaPct: null, marketPriceCents: null },
});

/** A valid entry, distinct for each i in 0 to 999. */
export function entryFixture(
  i: number,
  overrides: Partial<ListEntry> = {},
): ListEntry {
  const id = `00000000-0000-4000-8000-${i.toString().padStart(12, "0")}`;
  const cents = 100 + i;
  return {
    printingId: id,
    cardName: `Card ${i}`,
    setCode: "tst",
    setName: "Test Set",
    collectorNumber: String(i),
    requestedFinish: "normal",
    appliedFinish: "normal",
    askingPriceCents: cents,
    typedAmountCents: cents,
    typedCurrency: "usd",
    kind: "fair",
    confidence: "medium",
    deltaBp: 0,
    marketPriceCents: cents,
    evaluatedAt: LIST_NOW.toISOString(),
    href: `/Card%20${i}?price=${(cents / 100).toFixed(2)}&cur=usd&finish=normal&printing=${id}`,
    ...overrides,
  };
}

/** The stored value for `entries`. */
export function storedList(entries: readonly unknown[]): string {
  return JSON.stringify({ version: 1, entries });
}
