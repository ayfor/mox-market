// S6.2's fixtures (Test Manifest): list entries for the summary, built on
// S6.1's entryFixture shape so each passes parseListEntry. Printing ids are
// distinct within a list; finishes are normal and the typed amount is the
// USD asking price unless stated. The expected lines live in the tests (the
// copy lock scans non-test sources for ruled templates). Test support only:
// no app code imports it.
import type { ListEntry, ListKind } from "@/lib/list/types";
import { entryFixture } from "./list-entries";

/** The reference rate the CAD fixtures use: 1.3700 CAD per USD. */
export const RATE_13700 = Object.freeze({ rateE4: 13700, date: "2026-12-12" });

/** The per-row delta as the engine stores it, half away from zero. */
function rowDeltaBp(asking: number, market: number): number {
  const n = 10_000 * (asking - market);
  const q = Math.floor((2 * Math.abs(n) + market) / (2 * market));
  return q === 0 ? 0 : Math.sign(n) * q;
}

/** One entry: kind, asking and market cents, at index `i`. */
export function summaryRow(
  i: number,
  kind: ListKind,
  asking: number,
  market: number | null,
  overrides: Partial<ListEntry> = {},
): ListEntry {
  return entryFixture(i, {
    kind,
    askingPriceCents: asking,
    typedAmountCents: asking,
    marketPriceCents: market,
    deltaBp: market === null ? null : rowDeltaBp(asking, market),
    confidence: kind === "insufficient_data" ? "low" : "high",
    ...overrides,
  });
}

/** Rows numbered from `start`. */
const rows = (
  start: number,
  specs: readonly (readonly [ListKind, number, number | null])[],
): ListEntry[] =>
  specs.map(([kind, asking, market], k) =>
    summaryRow(start + k, kind, asking, market),
  );

/** F6's pinned fixture: 5 × buy (3340, 4360), fair (3900, 4000), 2 × wait (5300, 4000). */
export const CANONICAL: readonly ListEntry[] = rows(0, [
  ["buy", 3340, 4360],
  ["buy", 3340, 4360],
  ["buy", 3340, 4360],
  ["buy", 3340, 4360],
  ["buy", 3340, 4360],
  ["fair", 3900, 4000],
  ["wait", 5300, 4000],
  ["wait", 5300, 4000],
]);

/** CANONICAL rows 1 to 3, 6, 7, 8, an insufficient row and a foil fallback. */
export const MIXED: readonly ListEntry[] = [
  ...CANONICAL.slice(0, 3),
  ...CANONICAL.slice(5),
  summaryRow(20, "insufficient_data", 3340, null),
  summaryRow(21, "buy", 3340, 4360, {
    requestedFinish: "foil",
    appliedFinish: "normal",
  }),
];

/** CANONICAL rows 1 to 6: no Wait row. */
export const NO_WAIT: readonly ListEntry[] = CANONICAL.slice(0, 6);

/** CANONICAL rows 7 and 8: every priced row is Wait, over market. */
export const ALL_WAIT: readonly ListEntry[] = CANONICAL.slice(6);

/** Two Fair rows exactly at market. */
export const EQUAL_FAIR: readonly ListEntry[] = rows(0, [
  ["fair", 4000, 4000],
  ["fair", 4000, 4000],
]);

/** Equal sums with one Wait row. */
export const EQUAL_ONE_WAIT: readonly ListEntry[] = rows(0, [
  ["buy", 3340, 4360],
  ["wait", 5380, 4360],
]);

/** One priced Wait row alone. */
export const ONE_WAIT_ONLY: readonly ListEntry[] = rows(0, [
  ["wait", 5300, 4000],
]);

/** One priced Wait row and one insufficient row. */
export const ONE_WAIT_AND_INSUFFICIENT: readonly ListEntry[] = [
  ...ONE_WAIT_ONLY,
  summaryRow(1, "insufficient_data", 3340, null),
];

/** Odd-cent totals: 2003 against 3001. */
export const ODD_CENTS: readonly ListEntry[] = rows(0, [
  ["buy", 1001, 1500],
  ["buy", 1002, 1501],
]);

/** The ±7.65% boundary: +765 and −765 bp. */
export const BOUNDARY_765_ABOVE: readonly ListEntry[] = rows(0, [
  ["wait", 10765, 10000],
  ["wait", 10765, 10000],
]);
export const BOUNDARY_765_BELOW: readonly ListEntry[] = rows(0, [
  ["buy", 9235, 10000],
  ["buy", 9235, 10000],
]);

/** Just under the boundary: +764 and −764 bp. */
export const BOUNDARY_764_ABOVE: readonly ListEntry[] = rows(0, [
  ["wait", 10764, 10000],
  ["wait", 10764, 10000],
]);
export const BOUNDARY_764_BELOW: readonly ListEntry[] = rows(0, [
  ["buy", 9236, 10000],
  ["buy", 9236, 10000],
]);

/** 5 bp (shown 0.1) and 4 bp (shown 0.0). */
export const BOUNDARY_5BP: readonly ListEntry[] = rows(0, [
  ["wait", 10005, 10000],
  ["wait", 10005, 10000],
]);
export const BOUNDARY_4BP: readonly ListEntry[] = rows(0, [
  ["wait", 10004, 10000],
  ["wait", 10004, 10000],
]);

/** Exactly half a basis point above (+1) and below (−1). */
export const HALF_BP_ABOVE: readonly ListEntry[] = rows(0, [
  ["wait", 10001, 10000],
  ["fair", 10000, 10000],
]);
export const HALF_BP_BELOW: readonly ListEntry[] = rows(0, [
  ["fair", 9999, 10000],
  ["fair", 10000, 10000],
]);

/** 764.6 bp exact: 765 bp, shown 7.7 (S6.2d4). */
export const DOUBLE_ROUND: readonly ListEntry[] = rows(0, [
  ["wait", 26911, 25000],
  ["wait", 26912, 25000],
]);

/** 100 Wait rows at the parser's cap. */
export const LARGE: readonly ListEntry[] = Array.from({ length: 100 }, (_, i) =>
  summaryRow(i, "wait", 10_000_000, 9_000_000),
);

/** 100 Buy rows, asking 1000 + i against 1100 + i. */
export const HUNDRED: readonly ListEntry[] = Array.from(
  { length: 100 },
  (_, i) => summaryRow(i, "buy", 1000 + i, 1100 + i),
);

/** A Wait row under market (tampered storage; the engine never makes one). */
export const TAMPERED_WAIT: readonly ListEntry[] = rows(0, [
  ["wait", 3000, 4000],
  ["fair", 4000, 4000],
]);

/** A market sum past TOTAL_CENTS_MAX: the aggregate is null. */
export const OVER_BOUND: readonly ListEntry[] = [
  summaryRow(0, "buy", 3340, 4360),
  summaryRow(1, "fair", 3900, Number.MAX_SAFE_INTEGER, { deltaBp: -10000 }),
];
