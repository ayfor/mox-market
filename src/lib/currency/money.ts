// Money as text, client-safe (S6.1d16, Deviation 5): formatCents and
// formatMoney moved here unchanged from tiles.ts and format.ts, which
// re-export them, so every caller and every byte of output is the same.
// It imports only copy modules and constants, never the engine, its params
// or its templates, so client components (the /list rows) may import it
// (client-boundary.test.ts). Integer math, no Intl.
import { CURRENCY_SIGNS } from "@/lib/copy/currency";
import { FORM_LABELS } from "@/lib/copy/result-labels";
import type { Currency } from "./consts";

/** The minus sign for negative amounts. */
const MINUS = "−";

/** Integer cents as dollars, "$1,234.50"; integer math, no Intl. */
export function formatCents(cents: number): string {
  const sign = cents < 0 ? MINUS : "";
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const rest = (abs % 100).toString().padStart(2, "0");
  return `${sign}$${dollars}.${rest}`;
}

/** `cents` of `currency` as text: "$1,234.50" or "CA$1,234.50". */
export function formatMoney(cents: number, currency: Currency): string {
  const usd = formatCents(cents);
  if (currency === "usd") return usd;
  // formatCents writes "$" after an optional minus sign.
  return usd.replace(FORM_LABELS.pricePrefix, CURRENCY_SIGNS.cad);
}
