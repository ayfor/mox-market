// S6.1 T19 (AC-10; S6.1d16) and T15's delta rounding (S6.1d13): a row's
// asking price in the display currency, and the delta as a whole percent.
import { CAD_EVALUATION, entryFixture } from "@/lib/__fixtures__/list-entries";
import { describe, expect, test } from "vitest";
import { listEntryOf } from "./entry";
import { needsRate, rowPrice, wholePct } from "./money";

const RATE = { rateE4: 13700, date: "2026-12-12" };
const CAD_ROW = listEntryOf(CAD_EVALUATION);
const USD_ROW = entryFixture(0, {
  askingPriceCents: 7499,
  typedAmountCents: 7499,
});

describe("rowPrice (T19, AC-10)", () => {
  test("a CA$100.00 row shows CA$100.00 on a CAD display and its USD cents on a USD display", () => {
    expect(rowPrice(CAD_ROW, "cad", RATE)).toBe("CA$100.00");
    expect(rowPrice(CAD_ROW, "cad", null)).toBe("CA$100.00");
    expect(rowPrice(CAD_ROW, "usd", null)).toBe("$72.99");
    expect(rowPrice(CAD_ROW, "usd", RATE)).toBe("$72.99");
  });

  test("a USD row converts once on a CAD display, half up, and shows USD with no rate", () => {
    expect(rowPrice(USD_ROW, "cad", RATE)).toBe("CA$102.74");
    expect(rowPrice(USD_ROW, "usd", RATE)).toBe("$74.99");
    expect(rowPrice(USD_ROW, "cad", null)).toBe("$74.99");
  });

  test("only a USD row on a CAD display needs the rate", () => {
    expect(needsRate(USD_ROW, "cad")).toBe(true);
    expect(needsRate(USD_ROW, "usd")).toBe(false);
    expect(needsRate(CAD_ROW, "cad")).toBe(false);
    expect(needsRate(CAD_ROW, "usd")).toBe(false);
  });
});

describe("wholePct (T15; S6.1d13)", () => {
  test.each([
    [-2339, "−23%"],
    [3250, "+33%"],
    [-250, "−3%"],
    [-50, "−1%"],
    [-49, "0%"],
    [49, "0%"],
    [50, "+1%"],
    [0, "0%"],
    [6741, "+67%"],
  ])("%i bp → %s", (bp, text) => {
    expect(wholePct(bp)).toBe(text);
  });

  test("the minus is U+2212", () => {
    expect(wholePct(-2339).codePointAt(0)).toBe(0x2212);
  });
});
