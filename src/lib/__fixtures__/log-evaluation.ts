// S5.1's shared fixtures (Test Manifest): mh2 #12 (ID_A) and sld #2123
// (ID_B) as fake Scryfall cards priced per case, F1's canonical histories
// through the keyed reader at FIXTURE_AS_OF, and a clock fixed to
// 2026-10-10T12:00:00Z. Test support only: no app code imports it.
import type { EvaluationDeps } from "@/lib/evaluation/build-evaluation";
import {
  dailyHistory,
  FIXTURE_AS_OF,
  ramp,
} from "@/lib/recommendation/fixtures";
import type { PriceSnapshot } from "@/lib/recommendation/types";
import type { ScryfallCard } from "@/types/scryfall";
import { MH2_12_ID, scryfallCard, SLD_2123_ID } from "./esper-sentinel-prints";
import { historyKey, keyedHistoryReader } from "./keyed-history";

export const ID_A = MH2_12_ID;
export const ID_B = SLD_2123_ID;
export const LOG_NOW = new Date("2026-10-10T12:00:00Z");

/** A-rising's 30-day history (F1): ramp(30, 7304, 48) ending the day before asOf. */
export const A_RISING_HISTORY: readonly PriceSnapshot[] = dailyHistory(
  FIXTURE_AS_OF,
  ramp(30, 7304, 48),
);

const prices = (usd: string | null, usdFoil: string | null) => ({
  usd,
  usd_foil: usdFoil,
  usd_etched: null,
  eur: null,
  eur_foil: null,
  tix: null,
});

/** mh2 #12 with the given Scryfall prices; overrides win. */
export function mh2Card(
  usd: string | null,
  usdFoil: string | null = null,
  overrides: Partial<ScryfallCard> = {},
): ScryfallCard {
  return scryfallCard({
    id: ID_A,
    set: "mh2",
    collector_number: "12",
    prices: prices(usd, usdFoil),
    ...overrides,
  });
}

/** sld #2123: foil only. */
export function sldCard(usdFoil: string | null = "41.00"): ScryfallCard {
  return scryfallCard({
    id: ID_B,
    set: "sld",
    set_name: "Secret Lair Drop",
    set_type: "box",
    collector_number: "2123",
    finishes: ["foil"],
    nonfoil: false,
    prices: prices(null, usdFoil),
  });
}

/**
 * Evaluation deps over fixed printings: the named lookup answers the first,
 * the prints list is all of them, and the reader serves `series` by key.
 */
export function logEvaluationDeps(
  printings: readonly ScryfallCard[],
  series: Readonly<Record<string, readonly PriceSnapshot[]>> = {},
): EvaluationDeps {
  return {
    scryfall: {
      getCardByName: async () => printings[0],
      getAllPrintings: async () => [...printings],
    },
    reader: keyedHistoryReader(series, LOG_NOW),
    now: () => LOG_NOW,
    log: () => undefined,
  };
}

/** A-rising on mh2 #12: usd "80.00" and its history under (ID_A, normal). */
export function aRisingDeps(): EvaluationDeps {
  return logEvaluationDeps([mh2Card("80.00"), sldCard()], {
    [historyKey(ID_A, "normal")]: A_RISING_HISTORY,
  });
}
