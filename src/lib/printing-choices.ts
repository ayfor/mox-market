import "server-only";

// The Set picker's printing list (UI patch 2026-10-30), shared by GET
// /api/cards/printings and F12's find_printings tool (S12.1 AC-6, Deviation
// 2): an exact named lookup, every prints page, then selectablePrintings'
// list and order with only what an option needs. No prices, no images.
// Moved here verbatim from the route, so both callers classify a miss and a
// failure the same way: Scryfall's own 404 is not_found, anything else is
// upstream with the stage that failed. Reads and writes nothing else.
import { classifyLookupError } from "@/lib/evaluation/lookup-miss";
import { printingLine } from "@/lib/evaluation/printing-line";
import { selectablePrintings } from "@/lib/printings";
import {
  getAllPrintings,
  getCardByName,
  type RequestLimits,
} from "@/lib/scryfall";
import type { ScryfallCard } from "@/types/scryfall";

/** One Set picker option. */
export interface PrintingChoice {
  readonly id: string;
  readonly setName: string;
  /** Upper case, as the printing line shows it ("MH2"). */
  readonly setCode: string;
  readonly collectorNumber: string;
  /** "Modern Horizons 2 (MH2) · #12". */
  readonly label: string;
}

/** The Scryfall calls the lookup makes; the real client by default. */
export interface PrintingsClient {
  getCardByName(
    name: string,
    fuzzy: boolean,
    limits?: RequestLimits,
  ): Promise<ScryfallCard>;
  getAllPrintings(
    card: ScryfallCard,
    limits?: RequestLimits,
  ): Promise<ScryfallCard[]>;
}

export type PrintingChoicesResult =
  | { readonly status: "ok"; readonly data: PrintingChoice[] }
  /** Scryfall's own 404 on the exact lookup: no such card. */
  | { readonly status: "not_found" }
  /** Any other failure, never reported as not found (S2.4 ADV-3). */
  | {
      readonly status: "upstream";
      readonly stage: "lookup_failed" | "printings_failed";
      readonly error: unknown;
    };

export function choiceOf(printing: ScryfallCard): PrintingChoice {
  return {
    id: printing.id,
    setName: printing.set_name,
    setCode: printing.set.toUpperCase(),
    collectorNumber: printing.collector_number,
    label: printingLine(printing),
  };
}

/**
 * The selectable printings of `name` (already through parseCardParam), with
 * `limits` on every Scryfall call (PS-1). Never throws.
 */
export async function loadPrintingChoices(
  name: string,
  limits: RequestLimits,
  client: PrintingsClient = { getCardByName, getAllPrintings },
): Promise<PrintingChoicesResult> {
  // Scryfall's own 404 is an answer (no such card); any other failure is an
  // outage, never reported as not found (S2.4 ADV-3).
  let card: ScryfallCard;
  try {
    card = await client.getCardByName(name, false, limits);
  } catch (error) {
    if (classifyLookupError(error) !== "unavailable") {
      return { status: "not_found" };
    }
    return { status: "upstream", stage: "lookup_failed", error };
  }

  let printings: ScryfallCard[];
  try {
    const fetched: unknown = await client.getAllPrintings(card, limits);
    if (
      !Array.isArray(fetched) ||
      !fetched.every((entry) => entry !== null && typeof entry === "object")
    ) {
      throw new TypeError("malformed printings payload");
    }
    printings = fetched as ScryfallCard[];
  } catch (error) {
    return { status: "upstream", stage: "printings_failed", error };
  }

  return { status: "ok", data: selectablePrintings(printings).map(choiceOf) };
}
