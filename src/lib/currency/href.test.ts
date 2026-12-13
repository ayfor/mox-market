// S2.9 T4's currencyHref half and T6 (AC-3, AC-4; S2.9d11): the currency
// switch on a result page. It keeps card (the path), printing and finish,
// writes `cur`, and converts the typed amount once, half up; with no rate
// it keeps the number. T6: the switch invariant against the server's own
// conversion, so a switch never changes the engine's input.
import { describe, expect, test } from "vitest";
import { parsePriceCents } from "../evaluation/result-params";
import { cadToUsdCents, usdToCadCents } from "./convert";
import { currencyHref, priceCurrencyOf } from "./href";

const ID = "f8b6c532-b837-42b6-9ed2-0231d0779626";
const RATE = 14371;
const q = (s: string) => new URLSearchParams(s);

describe("currencyHref (T4)", () => {
  test("CAD to USD converts the typed price once and keeps finish and printing", () => {
    expect(
      currencyHref(
        q(`price=100&cur=cad&finish=foil&printing=${ID}`),
        "usd",
        RATE,
      ),
    ).toBe(`?price=69.58&cur=usd&finish=foil&printing=${ID}`);
  });

  test("switching back gives CA$99.99 (6958 × 1.4371 = 9999.35 → 9999; Risk 6)", () => {
    expect(
      currencyHref(
        q(`price=69.58&cur=usd&finish=foil&printing=${ID}`),
        "cad",
        RATE,
      ),
    ).toBe(`?price=99.99&cur=cad&finish=foil&printing=${ID}`);
  });

  test("with no rate the number is kept", () => {
    expect(currencyHref(q("price=100&cur=cad"), "usd", null)).toBe(
      "?price=100&cur=usd",
    );
  });

  test("a link without cur is a USD price: to CAD converts it and writes cur", () => {
    expect(currencyHref(q("price=74.99"), "cad", RATE)).toBe(
      "?price=107.77&cur=cad",
    );
    expect(currencyHref(q("price=74.99"), "usd", RATE)).toBe(
      "?price=74.99&cur=usd",
    );
  });

  test("an unparsable price is kept as typed", () => {
    expect(currencyHref(q("price=abc&cur=cad"), "usd", RATE)).toBe(
      "?price=abc&cur=usd",
    );
  });

  test("other parameters are dropped", () => {
    expect(currencyHref(q("price=1&utm=x&cur=usd"), "cad", RATE)).toBe(
      "?price=1.44&cur=cad",
    );
  });

  test("priceCurrencyOf: cur in any case, else USD", () => {
    expect(priceCurrencyOf(q("cur=CAD"))).toBe("cad");
    expect(priceCurrencyOf(q("cur=eur"))).toBe("usd");
    expect(priceCurrencyOf(q(""))).toBe("usd");
  });
});

/** The engine's USD cents for a typed amount in `cur`, as buildEvaluation computes them. */
const engineCents = (typed: string, cur: "usd" | "cad", rate: number) => {
  const cents = parsePriceCents(typed)!;
  return cur === "usd" ? cents : cadToUsdCents(cents, rate);
};

describe("the switch invariant (T6)", () => {
  test("every USD amount 1 to 99,999 at 1.4371: USD → CAD gives the same engine cents", () => {
    for (let usd = 1; usd <= 99_999; usd++) {
      const typed = `${Math.floor(usd / 100)}.${String(usd % 100).padStart(2, "0")}`;
      const href = currencyHref(q(`price=${typed}&cur=usd`), "cad", RATE);
      const cad = new URLSearchParams(href.slice(1)).get("price")!;
      const after = engineCents(cad, "cad", RATE);
      if (after !== usd) throw new Error(`USD ${usd} became ${after}`);
    }
  });

  test("every CAD amount 1 to 99,999: CAD → USD gives the cents a CAD submit gives", () => {
    for (let cad = 1; cad <= 99_999; cad++) {
      const typed = `${Math.floor(cad / 100)}.${String(cad % 100).padStart(2, "0")}`;
      const before = engineCents(typed, "cad", RATE);
      const href = currencyHref(q(`price=${typed}&cur=cad`), "usd", RATE);
      const usd = new URLSearchParams(href.slice(1)).get("price")!;
      if (before === 0) continue; // CA$0.01 below 1 cent USD is invalid either way
      const after = engineCents(usd, "usd", RATE);
      if (after !== before) throw new Error(`CAD ${cad}: ${before} → ${after}`);
    }
  });

  test("at 0.5 a USD → CAD switch can move an odd amount by one cent (Risk 2, documented)", () => {
    const moved = [1, 3, 5, 7].filter(
      (usd) => cadToUsdCents(usdToCadCents(usd, 5000), 5000) !== usd,
    );
    expect(moved.length).toBeGreaterThan(0);
  });
});
