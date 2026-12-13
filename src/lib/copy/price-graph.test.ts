// S2.8 T2 (AC-5; Deviation 1): the price graph's strings, pinned verbatim
// until Josh rules on them. S1.3's copy checks (tests/contract/copy-lock)
// cover the module like every module under src/lib/copy.
import { describe, expect, test } from "vitest";
import { MONTH_LABELS, PRICE_GRAPH_COPY } from "./price-graph";

describe("price graph copy (S2.8 T2)", () => {
  test("PRICE_GRAPH_COPY holds the plan's strings exactly", () => {
    expect(PRICE_GRAPH_COPY).toEqual({
      heading: "Price history",
      empty: "Not enough price history to graph.",
      summary:
        "Price history, {start} to {end}: low {low}, high {high}, latest {latest}. Your price {asking}.",
    });
    expect(Object.isFrozen(PRICE_GRAPH_COPY)).toBe(true);
  });

  test("MONTH_LABELS holds the twelve short month names in order", () => {
    expect(MONTH_LABELS).toEqual([
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ]);
    expect(MONTH_LABELS).toHaveLength(12);
    expect(Object.isFrozen(MONTH_LABELS)).toBe(true);
  });
});
