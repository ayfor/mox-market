// The client-safe half of currency formatting (S2.9d16, S2.9d11): the price
// fields' sign and the plain amount a field holds. It imports only copy
// modules and constants, never the engine, its params or its templates, so
// client components may import it (client-boundary.test.ts).
import { CURRENCY_SIGNS } from "@/lib/copy/currency";
import { FORM_LABELS } from "@/lib/copy/result-labels";
import type { Currency } from "./consts";

/** The sign a price field shows for `currency`: "$" or "CA$". */
export function currencySign(currency: Currency): string {
  return currency === "cad" ? CURRENCY_SIGNS.cad : FORM_LABELS.pricePrefix;
}

/** Integer cents as the plain amount a price field holds: 6958 as "69.58". */
export function centsToAmount(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new RangeError("cents must be a non-negative safe integer");
  }
  return `${Math.floor(cents / 100)}.${(cents % 100).toString().padStart(2, "0")}`;
}
