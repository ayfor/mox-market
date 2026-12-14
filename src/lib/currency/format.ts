// Money as text in either currency (S2.9d5). USD is formatCents unchanged,
// so a USD page is byte-identical to main; CAD is the same digits after
// CURRENCY_SIGNS.cad ("CA$1,234.50"). formatCents stays the one digit
// formatter. Server side: it reaches the engine's params through tiles.ts
// and its templates through fillTemplate; client modules use amount.ts.
import { CURRENCY_COPY, CURRENCY_SIGNS } from "@/lib/copy/currency";
import { MONTH_LABELS } from "@/lib/copy/price-graph";
import { FORM_LABELS } from "@/lib/copy/result-labels";
import { formatCents } from "@/lib/evaluation/tiles";
import { fillTemplate } from "@/lib/recommendation/copy";
import type { Currency, UsableRate } from "./consts";
import { usdToCadCents } from "./convert";

/** `cents` of `currency` as text: "$1,234.50" or "CA$1,234.50". */
export function formatMoney(cents: number, currency: Currency): string {
  const usd = formatCents(cents);
  if (currency === "usd") return usd;
  // formatCents writes "$" after an optional minus sign.
  return usd.replace(FORM_LABELS.pricePrefix, CURRENCY_SIGNS.cad);
}

export type { UsableRate } from "./consts";

/**
 * The formatter for USD cents on a page displayed in `display`: USD cents
 * unchanged, or converted once to CAD cents at the rate, half up. A CAD
 * display with no rate formats USD (never reached: the page falls back).
 */
export function usdFormatter(
  display: Currency,
  rate: UsableRate | null,
): (usdCents: number) => string {
  if (display === "usd" || rate === null) return formatCents;
  return (usdCents) => formatMoney(usdToCadCents(usdCents, rate.rateE4), "cad");
}

/** rate_e4 as the Bank writes it: 14371 as "1.4371". */
export function rateText(rateE4: number): string {
  return `${Math.floor(rateE4 / 10_000)}.${(rateE4 % 10_000).toString().padStart(4, "0")}`;
}

/** "2026-12-11" as "Dec 11" (MONTH_LABELS). */
export function shortDate(date: string): string {
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  return `${MONTH_LABELS[month - 1]} ${day}`;
}

/** CURRENCY_COPY.rateNote filled for `rate`. */
export function rateNote(rate: UsableRate): string {
  return fillTemplate(CURRENCY_COPY.rateNote, {
    date: shortDate(rate.date),
    rate: rateText(rate.rateE4),
  });
}
