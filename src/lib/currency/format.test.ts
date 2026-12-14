// S2.9 T2 (AC-2, AC-3; S2.9d3, S2.9d5): money as text in either currency,
// and the round trip. formatMoney for USD is formatCents unchanged; CAD is
// "CA$" before the same digits. The typed CAD amount is never converted
// back for display: the drift CA$100.00 → CA$99.99 exists only if a
// component calls both directions, and no component does (source scan).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { formatCents } from "../evaluation/tiles";
import { centsToAmount, currencySign } from "./amount";
import { cadToUsdCents, usdToCadCents } from "./convert";
import {
  formatMoney,
  rateNote,
  rateText,
  shortDate,
  usdFormatter,
} from "./format";

const RATE = { rateE4: 14371, date: "2026-12-11" };
const ROOT = path.resolve(__dirname, "..", "..", "..");

describe("formatMoney (T2)", () => {
  test.each([0, 1, 99, 100, 123450, 10_000_000])(
    "USD %i equals formatCents",
    (cents) => {
      expect(formatMoney(cents, "usd")).toBe(formatCents(cents));
    },
  );

  test("CAD prefixes CA$ with no space", () => {
    expect(formatMoney(123450, "cad")).toBe("CA$1,234.50");
    expect(formatMoney(123450, "usd")).toBe("$1,234.50");
    expect(formatMoney(0, "cad")).toBe("CA$0.00");
  });

  test("the round trip the rule avoids: CA$100.00 → 6958 → back is CA$99.99", () => {
    expect(
      formatMoney(usdToCadCents(cadToUsdCents(10000, 14371), 14371), "cad"),
    ).toBe("CA$99.99");
  });

  test("usdFormatter: USD unchanged; CAD converts once, half up", () => {
    expect(usdFormatter("usd", RATE)(8150)).toBe("$81.50");
    expect(usdFormatter("cad", RATE)(8150)).toBe("CA$117.12");
    expect(usdFormatter("cad", RATE)(15000)).toBe("CA$215.57");
    expect(usdFormatter("cad", null)(8150)).toBe("$81.50");
  });
});

describe("the price fields' helpers", () => {
  test("currencySign and centsToAmount", () => {
    expect(currencySign("usd")).toBe("$");
    expect(currencySign("cad")).toBe("CA$");
    expect(centsToAmount(6958)).toBe("69.58");
    expect(centsToAmount(9999)).toBe("99.99");
    expect(centsToAmount(5)).toBe("0.05");
    expect(centsToAmount(10000)).toBe("100.00");
    expect(() => centsToAmount(-1)).toThrow(RangeError);
  });
});

describe("the rate note (Deviation 1)", () => {
  test("is filled verbatim for RATE", () => {
    expect(rateText(14371)).toBe("1.4371");
    expect(rateText(10005)).toBe("1.0005");
    expect(shortDate("2026-12-11")).toBe("Dec 11");
    expect(rateNote(RATE)).toBe(
      "CAD amounts are converted from USD at the Bank of Canada daily rate for Dec 11: 1 USD = 1.4371 CAD. Indicative only.",
    );
  });
});

/** Every non-test component and page module. */
function components(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(
    (e) => {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) return components(rel);
      return /\.tsx$/.test(e.name) && !/\.test\./.test(e.name) ? [rel] : [];
    },
  );
}

test("no component imports both conversion directions, so a typed amount is never converted back (T2)", () => {
  const files = [...components("src/app"), ...components("src/components")];
  expect(files.length).toBeGreaterThan(20);
  const both = files.filter((f) => {
    const code = readFileSync(path.join(ROOT, f), "utf8");
    return /\busdToCadCents\b/.test(code) && /\bcadToUsdCents\b/.test(code);
  });
  expect(both).toEqual([]);
});
