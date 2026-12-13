import "server-only";

// The result page's server logic (S2.1d8; story Verification): lookup,
// printings, market snapshot and the engine, with Scryfall, the history
// reader, the clock and the log injectable. Never throws: every failure is a
// status the page renders (F2 Fields: never a 500).
import {
  defaultFinishFor,
  offeredFinishes,
  selectablePrintings,
  selectDefaultPrinting,
  withOfferedPrices,
} from "@/lib/printings";
import { classify, withCategory } from "@/lib/recommendation/classify";
import {
  computeTieredRecommendation,
  servedRecommendation,
} from "@/lib/recommendation/engine";
import { InvalidRecommendationInputError } from "@/lib/recommendation/errors";
import type {
  Finish,
  PriceSnapshot,
  Recommendation,
  TieredRecommendation,
} from "@/lib/recommendation/types";
import type { ShownFinish } from "@/lib/recommendation/ui-copy";
import { getAllPrintings, getCardByName } from "@/lib/scryfall";
import type { ScryfallCard } from "@/types/scryfall";
import {
  defaultHistoryReader,
  type PriceHistoryReader,
} from "./history-reader";
import {
  consoleLog,
  loadMarketSnapshot,
  type EvaluationLog,
} from "./load-market-snapshot";
import { classifyLookupError } from "./lookup-miss";

/** A validated query from parseResultParams. */
export interface EvaluationQuery {
  readonly card: string;
  readonly askingPriceCents: number;
  readonly finish: ShownFinish;
  /**
   * False when the URL named no finish and `finish` is the normal default.
   * A URL printing that does not offer that default is then evaluated in
   * its first offered finish (ruling 2026-11-03). Absent counts as true, so
   * a named finish is always evaluated as named (AC-9).
   */
  readonly finishFromUrl?: boolean;
  /**
   * The URL's printing, a lower-case Scryfall id (S2.3d2); null or absent is
   * the default printing. An id PrintingSelect does not offer is ignored.
   */
  readonly printing?: string | null;
}

/** Everything buildEvaluation reaches outside itself. */
export interface EvaluationDeps {
  readonly scryfall: {
    /** Throws on every miss and failure (S2.4d6); never resolves null. */
    getCardByName(name: string, fuzzy: boolean): Promise<ScryfallCard>;
    getAllPrintings(card: ScryfallCard): Promise<ScryfallCard[]>;
  };
  readonly reader: PriceHistoryReader;
  readonly now: () => Date;
  readonly log: EvaluationLog;
}

export const defaultEvaluationDeps: EvaluationDeps = Object.freeze({
  scryfall: Object.freeze({ getCardByName, getAllPrintings }),
  reader: defaultHistoryReader,
  now: () => new Date(),
  log: consoleLog,
});

/** The evaluated printing, as the card header shows it (D2). */
export type EvaluatedPrinting = Pick<
  ScryfallCard,
  | "id"
  | "name"
  | "set"
  | "set_name"
  | "collector_number"
  | "image_uris"
  | "card_faces"
>;

/** One PrintingSelect option: what its label shows and the finishes it offers. */
export interface PrintingOption {
  readonly id: string;
  readonly set: string;
  readonly set_name: string;
  readonly collector_number: string;
  /** offeredFinishes of the printing: normal before foil, never etched. */
  readonly finishes: readonly ShownFinish[];
}

/** What the selectors show for an ok evaluation (S2.3d4). */
export interface EvaluationSelection {
  /** selectablePrintings of the one print list, in its order. */
  readonly options: readonly PrintingOption[];
  /** The evaluated printing's id; not among the options only for the named-card fallback. */
  readonly printingId: string;
  /** The evaluated printing's offered finishes (FinishSelect's options). */
  readonly offeredFinishes: readonly ShownFinish[];
}

export type Evaluation =
  | {
      readonly status: "ok";
      readonly printing: EvaluatedPrinting;
      readonly selection: EvaluationSelection;
      readonly requestedFinish: ShownFinish;
      readonly appliedFinish: Finish;
      /** The served tier (Tier 1 while TIER2_ENABLED is false); the panel renders this. */
      readonly recommendation: Recommendation;
      /**
       * Both tiers from the one engine call, kept for S5.1's log (S3.1d9),
       * each carrying F4's signals.category (S4.1d6). No component reads
       * them and they never cross the client boundary.
       */
      readonly tiers: TieredRecommendation;
      readonly latestSnapshotAt: Date | null;
      readonly historyUnavailable: boolean;
      readonly syncStale: boolean;
      readonly now: Date;
      /**
       * The rows the one history read returned and its asOf, for the price
       * graph (S2.8d1): the same array the engine received, never re-read.
       * Empty when the read failed or timed out (historyUnavailable).
       */
      readonly priceHistory: {
        readonly asOf: string;
        readonly rows: readonly PriceSnapshot[];
      };
      /** The query's asking price, the graph's asking line (S2.8). */
      readonly askingPriceCents: number;
    }
  /** Scryfall failed or timed out: the error panel, nothing partial (AC-4). */
  | { readonly status: "error" }
  /** Scryfall's 404 with type "ambiguous": nothing computed (S2.4 AC-6). */
  | { readonly status: "ambiguous" }
  /** Scryfall's 404 without that type: nothing computed (S2.4 AC-7). */
  | { readonly status: "not_found" }
  /** The engine rejected the input: the validation string (F2 Fields). */
  | { readonly status: "invalid" };

/** A card object with the fields the page renders, as strings (ADV-4). */
function isEvaluablePrinting(value: unknown): value is ScryfallCard {
  if (value === null || typeof value !== "object") return false;
  const card = value as Record<string, unknown>;
  return (
    typeof card.id === "string" &&
    typeof card.name === "string" &&
    typeof card.set === "string" &&
    typeof card.set_name === "string" &&
    typeof card.collector_number === "string"
  );
}

/**
 * The printings payload when every entry is an object, else a TypeError: a
 * malformed entry fails the lookup like a failed page, so the default is
 * never picked from a partial list (S2.1d7, ADV-4).
 */
function printingsOf(fetched: unknown): ScryfallCard[] {
  if (
    !Array.isArray(fetched) ||
    !fetched.every((entry) => entry !== null && typeof entry === "object")
  ) {
    throw new TypeError("malformed printings payload");
  }
  return fetched as ScryfallCard[];
}

/**
 * F2 §Default printing for the requested finish. When foil is requested and
 * no candidate has a usable foil price, the default normal printing is
 * evaluated with the C1.21 fallback before the named-lookup card, which can
 * be a promo or a Secret Lair printing F2's predicate excludes (ADV-5,
 * S2.1d23; Josh can overturn). The named card only when neither finish has a
 * candidate.
 */
function pickPrinting(
  printings: readonly ScryfallCard[],
  finish: ShownFinish,
  named: ScryfallCard,
): ScryfallCard {
  return (
    selectDefaultPrinting(printings, finish) ??
    (finish === "foil" ? selectDefaultPrinting(printings, "normal") : null) ??
    named
  );
}

/** A selectable printing as a PrintingSelect option. */
function toOption(printing: ScryfallCard): PrintingOption {
  return {
    id: printing.id,
    set: printing.set,
    set_name: printing.set_name,
    collector_number: printing.collector_number,
    finishes: offeredFinishes(printing),
  };
}

/**
 * Lookup, printings, snapshot and recommendation for one query. Never
 * throws: Scryfall's JSON is unvalidated (request() casts it), so the whole
 * body sits in one try and any unexpected throw is the error panel (ADV-4).
 */
export async function buildEvaluation(
  query: EvaluationQuery,
  deps: EvaluationDeps = defaultEvaluationDeps,
): Promise<Evaluation> {
  try {
    return await evaluate(query, deps);
  } catch (error) {
    deps.log("evaluation_failed", error);
    return { status: "error" };
  }
}

async function evaluate(
  query: EvaluationQuery,
  deps: EvaluationDeps,
): Promise<Evaluation> {
  // The named lookup alone decides a miss (S2.4d8): Scryfall's 404 is an
  // answer, so it is not logged and nothing else is called; every other
  // throw is a failure and the error panel (AC-8).
  let named: ScryfallCard;
  try {
    named = await deps.scryfall.getCardByName(query.card, true);
  } catch (error) {
    const miss = classifyLookupError(error);
    if (miss !== "unavailable") return { status: miss };
    deps.log("scryfall_failed", error);
    return { status: "error" };
  }
  if (named === null || typeof named !== "object") {
    deps.log("scryfall_malformed", new TypeError("unusable lookup result"));
    return { status: "error" };
  }

  // A prints failure of any kind, a 404 included, is the error panel: the
  // name resolved, so it is never reported as not found.
  let printings: ScryfallCard[];
  try {
    printings = printingsOf(await deps.scryfall.getAllPrintings(named));
  } catch (error) {
    deps.log("scryfall_failed", error);
    return { status: "error" };
  }

  // One print list serves the default and the selector (S2.3d4, AC-3). A
  // URL printing is evaluated only when PrintingSelect offers it, so an
  // unknown, digital or etched-only id reaches neither Scryfall nor the
  // reader (AC-9); otherwise the default is picked as before.
  const selectable = selectablePrintings(printings);
  const chosen = selectable.find((option) => option.id === query.printing);
  const printing = chosen ?? pickPrinting(printings, query.finish, named);
  if (!isEvaluablePrinting(printing)) {
    deps.log("scryfall_malformed", new TypeError("unusable card object"));
    return { status: "error" };
  }
  // A chosen printing with no finish in the URL is evaluated in a finish it
  // offers: a foil-only set picked on an entry form is foil, not a normal it
  // does not have (ruling 2026-11-03). A finish the URL names stays as named.
  const finish =
    chosen !== undefined && query.finishFromUrl === false
      ? defaultFinishFor(chosen, query.finish)
      : query.finish;
  const now = deps.now();
  // A price counts only for a finish the printing offers, so the C1.21
  // fallback follows the finishes FinishSelect shows (AC-9, ADV-3).
  const snapshot = await loadMarketSnapshot({
    printing: withOfferedPrices(printing),
    requestedFinish: finish,
    reader: deps.reader,
    now,
    log: deps.log,
  });

  // One tiered call (F3 W1, S3.1d9): Tier 1 and Tier 2 together, the served
  // one picked under the shipped params. No log write and no console
  // fallback here: S5.1 logs the tiers (pivot, S3.1d2).
  let tiers: TieredRecommendation;
  try {
    tiers = computeTieredRecommendation(
      {
        askingPriceCents: query.askingPriceCents,
        cardId: printing.id,
        finish,
      },
      snapshot.market,
    );
  } catch (error) {
    if (error instanceof InvalidRecommendationInputError) {
      return { status: "invalid" };
    }
    deps.log("engine_failed", error);
    return { status: "error" };
  }

  // F4 W1 (S4.1d6): classify the printing being priced, the object already
  // in hand (never re-fetched, AC-6), at the market's asOf, then set the
  // category on both tiers before serving, so the served result, the tiers
  // and the panel agree. Display only: nothing else changes (S4.1d7).
  const classified = withCategory(
    tiers,
    classify(printing, snapshot.market.asOf),
  );

  return {
    status: "ok",
    printing,
    selection: {
      options: selectable.map(toOption),
      printingId: printing.id,
      offeredFinishes: offeredFinishes(printing),
    },
    requestedFinish: finish,
    appliedFinish: snapshot.market.appliedFinish,
    recommendation: servedRecommendation(classified),
    tiers: classified,
    latestSnapshotAt: snapshot.market.latestSnapshotAt,
    historyUnavailable: snapshot.historyUnavailable,
    syncStale: snapshot.syncStale,
    now,
    priceHistory: {
      asOf: snapshot.market.asOf,
      rows: snapshot.market.history,
    },
    askingPriceCents: query.askingPriceCents,
  };
}
