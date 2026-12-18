// S12.1's verdict fixtures (plan, Test Manifest): each a Scryfall double, a
// reader double and an optional rate double for buildEvaluation, and the
// tool arguments. Built from the existing
// fixtures (the Esper prints, dailyHistory, build-evaluation.test.ts's
// doubles). The expected page strings live in tools.test.ts, since the
// copy-lock scan reads every non-test source under src/ for locked
// sentences. Test support only: no app code imports it.
import {
  ESPER_SENTINEL_PRINTS,
  MH2_12_ID,
  scryfallCard,
  SLD_2123_ID,
} from "@/lib/__fixtures__/esper-sentinel-prints";
import type { EvaluationDeps } from "@/lib/evaluation/build-evaluation";
import {
  emptyHistoryReader,
  type PriceHistoryReader,
} from "@/lib/evaluation/history-reader";
import { dailyHistory } from "@/lib/recommendation/fixtures";
import type { ScryfallCard } from "@/types/scryfall";
import { vi } from "vitest";

export const NOW = new Date("2026-10-10T12:00:00.000Z");
export const AS_OF = "2026-10-10";
export const FLAT_30 = dailyHistory(AS_OF, Array(30).fill(5917));
export const SHOCK_HISTORY = dailyHistory(AS_OF, [
  ...Array(23).fill(10000),
  ...Array(7).fill(14500),
]);
export const RATE = { rateE4: 14371, date: "2026-10-09" } as const;

/** The named lookup's card: a promo, never the default (build-evaluation.test.ts's NAMED). */
export const NAMED = scryfallCard({
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  set: "pmh2",
  set_type: "promo",
  promo: true,
  prices: {
    usd: "48.00",
    usd_foil: "52.00",
    usd_etched: null,
    eur: null,
    eur_foil: null,
    tix: null,
  },
});

/** A reader over `history`, with fresh sync metadata. */
export function fixtureReader(history = FLAT_30): PriceHistoryReader {
  return {
    getPriceHistory: vi.fn<PriceHistoryReader["getPriceHistory"]>(async () => ({
      history,
      latestSnapshotAt: new Date("2026-10-10T06:00:00.000Z"),
    })),
    getHistoryFreshness: vi.fn<PriceHistoryReader["getHistoryFreshness"]>(
      async () => ({
        lastSuccessAt: new Date("2026-10-10T06:00:00.000Z"),
        sourceDate: "2026-10-09",
      }),
    ),
  };
}

/** A reader whose history read rejects (HISTORY-DOWN). */
export function failingReader(): PriceHistoryReader {
  return {
    getPriceHistory: vi.fn(async () => {
      throw new Error("history down");
    }),
    getHistoryFreshness: vi.fn(async () => ({
      lastSuccessAt: new Date("2026-10-10T06:00:00.000Z"),
      sourceDate: "2026-10-09",
    })),
  };
}

export const rateOk = () =>
  vi.fn<NonNullable<EvaluationDeps["rate"]>>(async () => ({
    status: "ok" as const,
    ...RATE,
  }));

const unpricedFoil = (p: ScryfallCard): ScryfallCard => ({
  ...p,
  prices: { ...p.prices, usd_foil: null },
});

export interface VerdictFixture {
  readonly name: string;
  readonly args: {
    card: string;
    price: number;
    currency?: "usd" | "cad";
    finish?: "normal" | "foil";
    /** A printing id, as find_printings lists it (W2). */
    printing?: string;
  };
  readonly named: () => ScryfallCard;
  readonly printings: () => ScryfallCard[];
  readonly reader: () => PriceHistoryReader;
  readonly rate?: () => EvaluationDeps["rate"];
}

export const VERDICTS: readonly VerdictFixture[] = [
  {
    name: "BUY",
    args: { card: "Esper Sentinel", price: 54 },
    named: () => NAMED,
    printings: () => [...ESPER_SENTINEL_PRINTS],
    reader: () => fixtureReader(),
  },
  {
    name: "FAIR",
    args: { card: "Esper Sentinel", price: 59 },
    named: () => NAMED,
    printings: () => [...ESPER_SENTINEL_PRINTS],
    reader: () => fixtureReader(),
  },
  {
    name: "WAIT",
    args: { card: "Esper Sentinel", price: 65 },
    named: () => NAMED,
    printings: () => [...ESPER_SENTINEL_PRINTS],
    reader: () => fixtureReader(),
  },
  {
    name: "INSUFFICIENT",
    args: { card: "Esper Sentinel", price: 74.99 },
    named: () => NAMED,
    printings: () => [...ESPER_SENTINEL_PRINTS],
    reader: () => emptyHistoryReader,
  },
  {
    name: "HISTORY-DOWN",
    args: { card: "Esper Sentinel", price: 74.99 },
    named: () => NAMED,
    printings: () => [...ESPER_SENTINEL_PRINTS],
    reader: failingReader,
  },
  {
    name: "FOIL-FALLBACK",
    args: { card: "Esper Sentinel", price: 54, finish: "foil" },
    named: () =>
      unpricedFoil(
        scryfallCard({
          id: MH2_12_ID,
          prices: { ...NAMED.prices, usd: "59.17" },
        }),
      ),
    printings: () => ESPER_SENTINEL_PRINTS.map(unpricedFoil),
    reader: () => fixtureReader(),
  },
  {
    name: "SHOCK",
    args: { card: "Esper Sentinel", price: 145 },
    named: () => NAMED,
    // mh2 #12 alone, priced at the shocked market, so it is the default.
    printings: () =>
      ESPER_SENTINEL_PRINTS.filter((p) => p.id === MH2_12_ID).map((p) => ({
        ...p,
        prices: { ...p.prices, usd: "145.00" },
      })),
    reader: () => fixtureReader(SHOCK_HISTORY),
  },
  {
    name: "CAD",
    args: { card: "Esper Sentinel", price: 77.6, currency: "cad" },
    named: () => NAMED,
    printings: () => [...ESPER_SENTINEL_PRINTS],
    reader: () => fixtureReader(),
    rate: rateOk,
  },
  {
    // W2 (PAR-1): a printing chosen from find_printings with no finish. The
    // SLD print is foil-only, so the page evaluates it as foil (ruling
    // 2026-11-03), not as a normal it does not offer.
    name: "CHOSEN-FOIL-ONLY",
    args: { card: "Esper Sentinel", price: 37, printing: SLD_2123_ID },
    named: () => NAMED,
    printings: () => [...ESPER_SENTINEL_PRINTS],
    reader: () => fixtureReader(),
  },
];

export const verdictNamed = (name: string): VerdictFixture => {
  const found = VERDICTS.find((v) => v.name === name);
  if (found === undefined) throw new Error(`no verdict fixture ${name}`);
  return found;
};

/** Fresh buildEvaluation deps for a fixture; `log` is the caller's. */
export function evaluationDepsOf(
  fixture: VerdictFixture,
  log: EvaluationDeps["log"] = vi.fn(),
): EvaluationDeps {
  return {
    scryfall: {
      getCardByName: vi.fn(async () => fixture.named()),
      getAllPrintings: vi.fn(async () => fixture.printings()),
    },
    reader: fixture.reader(),
    now: () => NOW,
    log,
    ...(fixture.rate ? { rate: fixture.rate() } : {}),
  };
}
