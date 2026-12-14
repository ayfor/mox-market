// S6.2 T5 and T6 (AC-1, AC-2, AC-4, AC-5, AC-7; S6.2d3, S6.2d4, S6.2d6,
// S6.2d8): the summary's lines, verbatim from F6's ruled templates, and the
// totals' currency: USD cents converted once each, never summed per row.
import {
  ALL_WAIT,
  BOUNDARY_4BP,
  BOUNDARY_5BP,
  BOUNDARY_764_ABOVE,
  BOUNDARY_764_BELOW,
  BOUNDARY_765_ABOVE,
  BOUNDARY_765_BELOW,
  CANONICAL,
  DOUBLE_ROUND,
  EQUAL_FAIR,
  EQUAL_ONE_WAIT,
  HALF_BP_ABOVE,
  HALF_BP_BELOW,
  HUNDRED,
  LARGE,
  MIXED,
  NO_WAIT,
  ODD_CENTS,
  RATE_13700,
  summaryRow,
  TAMPERED_WAIT,
} from "@/lib/__fixtures__/list-summary";
import * as convert from "@/lib/currency/convert";
import { afterEach, describe, expect, test, vi } from "vitest";
import { aggregate } from "./aggregate";
import { rowPrice } from "./money";
import { pctTenths, summaryLines, type SummaryLines } from "./summary-text";
import type { ListEntry } from "./types";

vi.mock("@/lib/currency/convert", async (original) => {
  const actual = await original<typeof import("@/lib/currency/convert")>();
  return { ...actual, usdToCadCents: vi.fn(actual.usdToCadCents) };
});

afterEach(() => vi.mocked(convert.usdToCadCents).mockClear());

const usd = (entries: readonly ListEntry[]): SummaryLines =>
  summaryLines(aggregate(entries)!, "usd", null);

describe("the lines in USD (T5)", () => {
  test.each<
    [
      string,
      readonly ListEntry[],
      string | null,
      string,
      string | null,
      string | null,
    ]
  >([
    [
      "CANONICAL",
      CANONICAL,
      "5 Buy, 1 Fair, 2 Wait",
      "Asking $312.00 against $338.00 market, 7.7% below",
      "2 Wait cards are $26.00 over market",
      null,
    ],
    [
      "MIXED",
      MIXED,
      "3 Buy, 1 Fair, 2 Wait",
      "Asking $245.20 against $250.80 market, 2.2% below",
      "2 Wait cards are $26.00 over market",
      "6 of 8 cards priced",
    ],
    [
      "NO_WAIT",
      NO_WAIT,
      "5 Buy, 1 Fair, 0 Wait",
      "Asking $206.00 against $258.00 market, 20.2% below",
      null,
      null,
    ],
    [
      "ALL_WAIT",
      ALL_WAIT,
      "0 Buy, 0 Fair, 2 Wait",
      "Asking $106.00 against $80.00 market, 32.5% above",
      "2 Wait cards are $26.00 over market",
      null,
    ],
    [
      "EQUAL_FAIR",
      EQUAL_FAIR,
      "0 Buy, 2 Fair, 0 Wait",
      "Asking $80.00, equal to market",
      null,
      null,
    ],
    [
      "EQUAL_ONE_WAIT",
      EQUAL_ONE_WAIT,
      "1 Buy, 0 Fair, 1 Wait",
      "Asking $87.20, equal to market",
      "1 Wait card is $10.20 over market",
      null,
    ],
    [
      "ODD_CENTS",
      ODD_CENTS,
      null,
      "Asking $20.03 against $30.01 market, 33.3% below",
      null,
      null,
    ],
    [
      "BOUNDARY_765 above",
      BOUNDARY_765_ABOVE,
      null,
      "Asking $215.30 against $200.00 market, 7.7% above",
      "2 Wait cards are $15.30 over market",
      null,
    ],
    [
      "BOUNDARY_765 below",
      BOUNDARY_765_BELOW,
      null,
      "Asking $184.70 against $200.00 market, 7.7% below",
      null,
      null,
    ],
    [
      "BOUNDARY_764 above",
      BOUNDARY_764_ABOVE,
      null,
      "Asking $215.28 against $200.00 market, 7.6% above",
      "2 Wait cards are $15.28 over market",
      null,
    ],
    [
      "BOUNDARY_764 below",
      BOUNDARY_764_BELOW,
      null,
      "Asking $184.72 against $200.00 market, 7.6% below",
      null,
      null,
    ],
    [
      "BOUNDARY_5BP",
      BOUNDARY_5BP,
      null,
      "Asking $200.10 against $200.00 market, 0.1% above",
      "2 Wait cards are $0.10 over market",
      null,
    ],
    [
      "BOUNDARY_4BP",
      BOUNDARY_4BP,
      null,
      "Asking $200.08 against $200.00 market, 0.0% above",
      "2 Wait cards are $0.08 over market",
      null,
    ],
    [
      "HALF_BP above",
      HALF_BP_ABOVE,
      "0 Buy, 1 Fair, 1 Wait",
      "Asking $200.01 against $200.00 market, 0.0% above",
      "1 Wait card is $0.01 over market",
      null,
    ],
    [
      "HALF_BP below",
      HALF_BP_BELOW,
      "0 Buy, 2 Fair, 0 Wait",
      "Asking $199.99 against $200.00 market, 0.0% below",
      null,
      null,
    ],
    [
      "DOUBLE_ROUND",
      DOUBLE_ROUND,
      null,
      "Asking $538.23 against $500.00 market, 7.7% above",
      "2 Wait cards are $38.23 over market",
      null,
    ],
    [
      "LARGE",
      LARGE,
      "0 Buy, 0 Fair, 100 Wait",
      "Asking $10,000,000.00 against $9,000,000.00 market, 11.1% above",
      "100 Wait cards are $1,000,000.00 over market",
      null,
    ],
    [
      "HUNDRED",
      HUNDRED,
      "100 Buy, 0 Fair, 0 Wait",
      "Asking $1,049.50 against $1,149.50 market, 8.7% below",
      null,
      null,
    ],
    [
      "TAMPERED_WAIT (premium below 0: no Wait line, S6.2d6)",
      TAMPERED_WAIT,
      "0 Buy, 1 Fair, 1 Wait",
      "Asking $70.00 against $80.00 market, 12.5% below",
      null,
      null,
    ],
  ])("%s", (_name, entries, counts, totals, waitPremium, coverage) => {
    const lines = usd(entries);
    expect(lines.heading).toBe("List summary");
    if (counts !== null) expect(lines.counts).toBe(counts);
    expect(lines.totals).toBe(totals);
    expect(lines.waitPremium).toBe(waitPremium);
    expect(lines.coverage).toBe(coverage);
  });

  test("a Wait premium of exactly 0 shows no Wait line", () => {
    const lines = usd([
      summaryRow(0, "wait", 4000, 4000),
      summaryRow(1, "fair", 4000, 4000),
    ]);
    expect(lines.waitPremium).toBeNull();
  });

  test.each<[number, string]>([
    [769, "7.7"],
    [-769, "7.7"],
    [765, "7.7"],
    [764, "7.6"],
    [5, "0.1"],
    [4, "0.0"],
    [0, "0.0"],
    [1111, "11.1"],
    [3326, "33.3"],
    [10000, "100.0"],
    [23456, "234.6"],
  ])("pctTenths(%i) is %s", (bp, shown) => {
    expect(pctTenths(bp)).toBe(shown);
  });

  test("no line holds an em dash", () => {
    for (const entries of [CANONICAL, MIXED, EQUAL_ONE_WAIT, LARGE]) {
      for (const line of Object.values(usd(entries))) {
        if (line !== null) expect(line).not.toContain("—");
      }
    }
  });
});

describe("currency (T6, AC-7)", () => {
  test("CANONICAL in CAD: each total converted once, not summed per row", () => {
    const lines = summaryLines(aggregate(CANONICAL)!, "cad", RATE_13700);
    expect(lines.totals).toBe(
      "Asking CA$427.44 against CA$463.06 market, 7.7% below",
    );
    expect(lines.waitPremium).toBe("2 Wait cards are CA$35.62 over market");
    expect(lines.counts).toBe("5 Buy, 1 Fair, 2 Wait");
    const actual = convert.usdToCadCents;
    const askingRows = CANONICAL.reduce(
      (s, e) => s + actual(e.askingPriceCents, RATE_13700.rateE4),
      0,
    );
    const marketRows = CANONICAL.reduce(
      (s, e) => s + actual(e.marketPriceCents!, RATE_13700.rateE4),
      0,
    );
    expect(askingRows).toBe(42745);
    expect(marketRows).toBe(46305);
    expect(actual(31200, RATE_13700.rateE4)).toBe(42744);
    expect(actual(33800, RATE_13700.rateE4)).toBe(46306);
    expect(lines.totals).not.toContain("CA$427.45");
    expect(lines.totals).not.toContain("CA$463.05");
  });

  test("EQUAL_ONE_WAIT in CAD stays equal: CA$119.46", () => {
    const lines = summaryLines(aggregate(EQUAL_ONE_WAIT)!, "cad", RATE_13700);
    expect(lines.totals).toBe("Asking CA$119.46, equal to market");
    const actual = convert.usdToCadCents;
    expect(
      EQUAL_ONE_WAIT.reduce(
        (s, e) => s + actual(e.askingPriceCents, RATE_13700.rateE4),
        0,
      ),
    ).toBe(11947);
  });

  test("a CAD-typed entry contributes its USD cents, never its typed amount", () => {
    const cadTyped = summaryRow(5, "wait", 7299, 4360, {
      typedCurrency: "cad",
      typedAmountCents: 10000,
    });
    const summary = aggregate([summaryRow(0, "buy", 3340, 4360), cadTyped])!;
    expect(summary.askingCents).toBe(3340 + 7299);
    expect(summaryLines(summary, "usd", null).totals).toBe(
      "Asking $106.39 against $87.20 market, 22.0% above",
    );
  });

  test("CAD-typed rows added at 13700 and shown at 14000: the total follows today's rate, the rows keep their typed CA$100.00 (PR #42 review AGG-1)", () => {
    // Each row was typed as CA$100.00 when the rate was 1.3700 and stored as
    // its USD cents. The summary sums USD cents and converts once at today's
    // rate (C4 ruling 3), so the CAD asking total drifts from the sum of the
    // rows shown by the rate change since each add, not by a cent.
    const usdCents = convert.cadToUsdCents(10000, RATE_13700.rateE4);
    expect(usdCents).toBe(7299);
    const typed = [0, 1].map((i) =>
      summaryRow(i, "buy", usdCents, 8000, {
        typedCurrency: "cad",
        typedAmountCents: 10000,
      }),
    );
    const later = { rateE4: 14000, date: "2027-03-01" };
    expect(typed.map((e) => rowPrice(e, "cad", later))).toEqual([
      "CA$100.00",
      "CA$100.00",
    ]);
    expect(summaryLines(aggregate(typed)!, "cad", later).totals).toBe(
      "Asking CA$204.37 against CA$224.00 market, 8.8% below",
    );
    // At the add-day rate the gap is the one cent of the round trip.
    expect(summaryLines(aggregate(typed)!, "cad", RATE_13700).totals).toBe(
      "Asking CA$199.99 against CA$219.20 market, 8.8% below",
    );
  });

  test("CAD with no usable rate: the USD lines", () => {
    expect(summaryLines(aggregate(CANONICAL)!, "cad", null)).toEqual(
      usd(CANONICAL),
    );
  });

  test("USD with a rate: the USD lines, and usdToCadCents is never called", () => {
    vi.mocked(convert.usdToCadCents).mockClear();
    expect(summaryLines(aggregate(CANONICAL)!, "usd", RATE_13700)).toEqual(
      usd(CANONICAL),
    );
    expect(convert.usdToCadCents).not.toHaveBeenCalled();
  });
});
