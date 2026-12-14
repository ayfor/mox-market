// A row's asking price and delta as text (S6.1d13, S6.1d16; AC-10).
// Client-safe: the shipped formatter (money.ts), the conversion arithmetic
// and types only.
import type { Currency, UsableRate } from "@/lib/currency/consts";
import { usdToCadCents } from "@/lib/currency/convert";
import { formatMoney } from "@/lib/currency/money";
import type { ListEntry } from "./types";

/** The minus sign for negative percentages (U+2212), as the tiles write it. */
const MINUS = "−";

/**
 * True when the row needs the rate: a USD-typed entry on a CAD display.
 * A CAD-typed entry shows its typed amount; a USD display shows USD cents.
 */
export function needsRate(
  entry: Pick<ListEntry, "typedCurrency">,
  display: Currency,
): boolean {
  return display === "cad" && entry.typedCurrency === "usd";
}

/**
 * The asking price as the row shows it (S6.1d16):
 *   display USD           the stored USD cents, whatever was typed
 *   display CAD, CAD typed the typed CAD amount, no rate needed
 *   display CAD, USD typed the USD cents converted once at the rate, half
 *                          up; with no usable rate, the USD cents
 */
export function rowPrice(
  entry: Pick<
    ListEntry,
    "askingPriceCents" | "typedAmountCents" | "typedCurrency"
  >,
  display: Currency,
  rate: UsableRate | null,
): string {
  if (display === "usd") return formatMoney(entry.askingPriceCents, "usd");
  if (entry.typedCurrency === "cad") {
    return formatMoney(entry.typedAmountCents, "cad");
  }
  if (rate === null) return formatMoney(entry.askingPriceCents, "usd");
  return formatMoney(usdToCadCents(entry.askingPriceCents, rate.rateE4), "cad");
}

/**
 * deltaBp as a whole percent (S6.1d13): deltaBp / 100 rounded half away
 * from zero in integers, "+" for positive, U+2212 for negative, "0%" for
 * zero. −2339 → "−23%", 3250 → "+33%", −50 → "−1%", −49 → "0%".
 */
export function wholePct(deltaBp: number): string {
  const abs = Math.abs(deltaBp);
  const whole = Math.floor((abs + 50) / 100);
  if (whole === 0) return "0%";
  return `${deltaBp > 0 ? "+" : MINUS}${whole}%`;
}
