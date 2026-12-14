// The list summary's aggregate (S6.2d1, S6.2d2, S6.2d5; F6 §Aggregate; C4
// rulings 2 and 10). A pure function over stored entries: integer cents and
// integer basis points only, no float in the money path, no clock, no I/O.
// It imports types only and lives outside the engine directory (C4.15), so
// the /list client may call it. Formatting happens in summary-text.ts.
import type { ListEntry } from "./types";

/**
 * The largest Σasking or Σmarket the aggregate accepts: US$1 billion in
 * cents (S6.2d5). It keeps `2 × 10000 × Σ + Σ` (the delta's division) and
 * `Σ × RATE_MAX_E4` (the CAD conversion) inside Number.MAX_SAFE_INTEGER.
 * Only tampered storage reaches it: the parser caps a row's asking price at
 * 10,000,000 cents, so 100 rows total at most 1,000,000,000.
 */
export const TOTAL_CENTS_MAX = 100_000_000_000;

/** Basis points per whole: the delta is 10000 × (asking − market) ÷ market. */
const BP_SCALE = 10_000;

export interface ListSummary {
  /** Priced rows by kind (excluded rows are not counted by kind). */
  readonly counts: {
    readonly buy: number;
    readonly fair: number;
    readonly wait: number;
  };
  /** Σ askingPriceCents over priced rows, USD cents. */
  readonly askingCents: number;
  /** Σ marketPriceCents over priced rows, USD cents. */
  readonly marketCents: number;
  /** 10000 × (asking − market) ÷ market, half away from zero; 0 with no market. */
  readonly deltaBp: number;
  /** Priced Wait rows. */
  readonly waitCount: number;
  /** Σ (asking − market) over priced Wait rows, USD cents. */
  readonly waitPremiumCents: number;
  /** Rows counted in the totals. */
  readonly priced: number;
  /** Every entry in the snapshot. */
  readonly total: number;
}

/**
 * n ÷ d rounded half away from zero, for integers with d > 0:
 * sign(n) × floor((2|n| + d) ÷ 2d). The only division in this module. The
 * floor is taken by subtracting the remainder, so the quotient is an exact
 * integer division; a zero result is 0, never −0.
 */
export function divHalfAway(n: number, d: number): number {
  const top = 2 * Math.abs(n) + d;
  const bottom = 2 * d;
  const quotient = (top - (top % bottom)) / bottom;
  if (quotient === 0) return 0;
  return n < 0 ? -quotient : quotient;
}

/**
 * A priced row (F6, C4 ruling 10): kind Buy, Fair or Wait, a market price,
 * and the applied finish equal to the requested one. Insufficient-data rows,
 * fallback rows and rows with no market price are excluded.
 */
export function isPriced(
  entry: ListEntry,
): entry is ListEntry & { readonly marketPriceCents: number } {
  return (
    (entry.kind === "buy" || entry.kind === "fair" || entry.kind === "wait") &&
    entry.marketPriceCents !== null &&
    entry.appliedFinish === entry.requestedFinish
  );
}

/**
 * The summary of `entries`, or null when either sum exceeds TOTAL_CENTS_MAX
 * (the caller then hides the panel). Reads stored fields only; the stored
 * per-row deltaBp is not used (the weighted delta comes from the sums).
 */
export function aggregate(entries: readonly ListEntry[]): ListSummary | null {
  let buy = 0;
  let fair = 0;
  let wait = 0;
  let askingCents = 0;
  let marketCents = 0;
  let waitPremiumCents = 0;
  for (const entry of entries) {
    if (!isPriced(entry)) continue;
    askingCents += entry.askingPriceCents;
    marketCents += entry.marketPriceCents;
    if (askingCents > TOTAL_CENTS_MAX || marketCents > TOTAL_CENTS_MAX) {
      return null;
    }
    if (entry.kind === "buy") buy += 1;
    else if (entry.kind === "fair") fair += 1;
    else {
      wait += 1;
      waitPremiumCents += entry.askingPriceCents - entry.marketPriceCents;
    }
  }
  const priced = buy + fair + wait;
  const deltaBp =
    marketCents > 0
      ? divHalfAway(BP_SCALE * (askingCents - marketCents), marketCents)
      : 0;
  return {
    counts: { buy, fair, wait },
    askingCents,
    marketCents,
    deltaBp,
    waitCount: wait,
    waitPremiumCents,
    priced,
    total: entries.length,
  };
}
