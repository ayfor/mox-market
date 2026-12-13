// S2.9 T4's currencyHref half and T6 (AC-3, AC-4; S2.9d11): the currency
// switch on a result page. It keeps card (the path), printing and finish,
// writes `cur`, and converts the typed amount once, half up; with no rate
// it keeps the number. T6: the switch invariant against the server's own
// conversion, so a switch never changes the engine's input.
import { describe, expect, test } from "vitest";
import {
  parsePriceCents,
  parseResultParams,
} from "../evaluation/result-params";
import { cadToUsdCents, usdToCadCents } from "./convert";
import {
  currencyHref,
  priceCurrencyOf,
  switchedPrice,
  switchTarget,
  typedPriceOf,
} from "./href";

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

  test("switching back with no record of the switch gives CA$99.99 (6958 × 1.4371 = 9999.35 → 9999; Risk 6)", () => {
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

// Critique L1: a switch back to the currency the price was typed in, while
// the URL still holds the converted price, restores the typed text, so a
// toggle never drifts (CA$100.00 → US$69.58 → CA$100.00, not CA$99.99).
describe("switching back restores the typed price (critique L1)", () => {
  const ORIGIN = {
    from: { price: "100", cur: "cad" as const },
    to: { price: "69.58", cur: "usd" as const },
  };

  test("CA$100.00 → US$69.58 → CA$100.00", () => {
    const there = currencyHref(
      q(`price=100&cur=cad&finish=foil&printing=${ID}`),
      "usd",
      RATE,
    );
    expect(there).toBe(`?price=69.58&cur=usd&finish=foil&printing=${ID}`);
    const origin = {
      from: typedPriceOf(q(`price=100&cur=cad`)),
      to: typedPriceOf(q(there.slice(1))),
    };
    expect(origin).toEqual(ORIGIN);
    expect(
      currencyHref(
        q(`price=69.58&cur=usd&finish=foil&printing=${ID}`),
        "cad",
        RATE,
        origin,
      ),
    ).toBe(`?price=100&cur=cad&finish=foil&printing=${ID}`);
  });

  test("the way back needs no rate (a stale tab, critique L2)", () => {
    expect(switchedPrice(q("price=69.58&cur=usd"), "cad", null, ORIGIN)).toBe(
      "100",
    );
    expect(switchedPrice(q("price=69.58&cur=usd"), "cad", 14000, ORIGIN)).toBe(
      "100",
    );
  });

  test("a price changed since the switch converts as usual", () => {
    expect(switchedPrice(q("price=70&cur=usd"), "cad", RATE, ORIGIN)).toBe(
      "100.60",
    );
  });

  test("an origin for the other direction is ignored", () => {
    expect(switchedPrice(q("price=100&cur=cad"), "usd", RATE, ORIGIN)).toBe(
      "69.58",
    );
  });

  test("a link without cur matches an origin typed in USD", () => {
    const origin = {
      from: typedPriceOf(q("price=74.99")),
      to: { price: "107.77", cur: "cad" as const },
    };
    expect(origin.from).toEqual({ price: "74.99", cur: "usd" });
    expect(switchedPrice(q("price=107.77&cur=cad"), "usd", RATE, origin)).toBe(
      "74.99",
    );
  });
});

// Critique L2: the switch converts with the rate the page was rendered with;
// the server converts a CAD price with the rate stored at request time. A
// rate stored between the two (a tab left open across the 17:00 UTC cron)
// can therefore move the engine's input on the first switch. Pinned here so
// the behaviour is explicit; the way back (above) needs no rate, and every
// page view re-renders with the server's rate.
describe("a rate stored between render and switch (critique L2, documented)", () => {
  test("US$69.58 switched at 1.4371 and evaluated at 1.4000 is 7142 USD cents", () => {
    const href = currencyHref(q("price=69.58&cur=usd"), "cad", RATE);
    expect(href).toBe("?price=99.99&cur=cad");
    expect(engineCents("99.99", "cad", 14000)).toBe(7142);
    expect(engineCents("99.99", "cad", RATE)).toBe(6958);
  });
});

// Codex review of PR #38: a USD price whose CAD amount is over the $100,000
// field cap must not navigate to a URL the page rejects.
describe("a conversion outside the asking-price range (Codex, PR #38)", () => {
  test("US$100,000 → CAD at 1.4371 (CA$143,710) keeps the USD price and leaves cur out", () => {
    const search = q(`price=100000&cur=usd&finish=foil&printing=${ID}`);
    expect(switchTarget(search, "cad", RATE)).toEqual({
      price: "100000",
      cur: null,
    });
    const href = currencyHref(search, "cad", RATE);
    expect(href).toBe(`?price=100000&finish=foil&printing=${ID}`);
    // The page accepts it: a USD price shown in the just-stored preference.
    const parsed = parseResultParams(
      "Esper%20Sentinel",
      Object.fromEntries(new URLSearchParams(href)),
      "cad",
    );
    expect(parsed).toMatchObject({
      kind: "ok",
      askingPriceCents: 10_000_000,
      priceCurrency: "usd",
      curFromUrl: false,
      displayCurrency: "cad",
    });
  });

  test("the boundary: US$69,584.00 converts (CA$99,999.17), US$69,585.00 does not (CA$100,000.60)", () => {
    expect(currencyHref(q("price=69584&cur=usd"), "cad", RATE)).toBe(
      "?price=99999.17&cur=cad",
    );
    expect(currencyHref(q("price=69585&cur=usd"), "cad", RATE)).toBe(
      "?price=69585",
    );
  });

  test("switching back to USD from that page restores the typed price with cur=usd", () => {
    expect(currencyHref(q("price=100000"), "usd", RATE)).toBe(
      "?price=100000&cur=usd",
    );
  });

  test("every converted href the switch writes parses as a valid price (USD 1 to 100,000 dollars, stepped)", () => {
    for (let dollars = 1; dollars <= 100_000; dollars += 997) {
      for (const amount of [`${dollars}`, "100000", "0.01"]) {
        const href = currencyHref(q(`price=${amount}&cur=usd`), "cad", RATE);
        const price = new URLSearchParams(href).get("price")!;
        expect(parsePriceCents(price)).not.toBeNull();
      }
    }
  });
});
