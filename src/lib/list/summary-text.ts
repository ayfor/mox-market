// The list summary as text (S6.2d3, S6.2d4, S6.2d6, S6.2d8; F6 §Aggregate,
// §Display currency; C4 rulings 2 and 3). The display edge: the only place a
// summary string is filled and the only place a total is converted. Facts
// only: counts, totals, the difference and the Wait premium. Client-safe:
// copy, the shipped formatter, the conversion arithmetic and types.
import { LIST_COPY } from "@/lib/copy/list";
import type { Currency, UsableRate } from "@/lib/currency/consts";
import { usdToCadCents } from "@/lib/currency/convert";
import { formatMoney } from "@/lib/currency/money";
import { divHalfAway, type ListSummary } from "./aggregate";
import { fillListCopy } from "./fill";

export interface SummaryLines {
  readonly heading: string;
  readonly counts: string;
  readonly totals: string;
  /** Null with no priced Wait row, or a premium not above 0 (S6.2d6). */
  readonly waitPremium: string | null;
  /** Null when every row is priced. */
  readonly coverage: string | null;
}

/**
 * |deltaBp| as a percentage to one decimal, no sign (the word carries it):
 * |deltaBp| ÷ 10 half away from zero, in integers (S6.2d4). 769 → "7.7",
 * 765 → "7.7", 764 → "7.6", 4 → "0.0", 10000 → "100.0".
 */
export function pctTenths(deltaBp: number): string {
  const tenths = divHalfAway(Math.abs(deltaBp), 10);
  const rest = tenths % 10;
  return `${String((tenths - rest) / 10)}.${String(rest)}`;
}

/**
 * The summary's lines for `display`. Totals and the Wait premium are USD
 * cents converted once each, half up, when the display is CAD and a usable
 * rate exists (S6.2d8); otherwise they show in USD. Summing converted rows
 * is deliberately not done: it drifts by a cent per row.
 */
export function summaryLines(
  summary: ListSummary,
  display: Currency,
  rate: UsableRate | null,
): SummaryLines {
  const money = (usdCents: number): string =>
    display === "cad" && rate !== null
      ? formatMoney(usdToCadCents(usdCents, rate.rateE4), "cad")
      : formatMoney(usdCents, "usd");

  const asking = money(summary.askingCents);
  let totals: string;
  if (summary.askingCents === summary.marketCents) {
    totals = fillListCopy(LIST_COPY.totalsEqual, { asking });
  } else {
    totals = fillListCopy(
      summary.askingCents < summary.marketCents
        ? LIST_COPY.totalsBelow
        : LIST_COPY.totalsAbove,
      {
        asking,
        market: money(summary.marketCents),
        pct: pctTenths(summary.deltaBp),
      },
    );
  }

  let waitPremium: string | null = null;
  if (summary.waitCount > 0 && summary.waitPremiumCents > 0) {
    const amount = money(summary.waitPremiumCents);
    waitPremium =
      summary.waitCount === 1
        ? fillListCopy(LIST_COPY.waitPremiumOne, { amount })
        : fillListCopy(LIST_COPY.waitPremiumMany, {
            n: summary.waitCount,
            amount,
          });
  }

  return {
    heading: LIST_COPY.summaryHeading,
    counts: fillListCopy(LIST_COPY.counts, summary.counts),
    totals,
    waitPremium,
    coverage:
      summary.priced < summary.total
        ? fillListCopy(LIST_COPY.coverage, {
            priced: summary.priced,
            total: summary.total,
          })
        : null,
  };
}
