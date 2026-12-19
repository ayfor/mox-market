// S2.9 T1 (AC-2, AC-3; S2.9d2, S2.9d3): the only conversion arithmetic.
// Every row of the plan's "Expected conversions", exactly; round half up
// against a BigInt reference; RangeError on bad input; and the module's
// purity (no React, Next or app import).
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { cadToUsdCents, roundHalfUp, usdToCadCents } from "./convert";

const RATE = 14371;

describe("Expected conversions (T1)", () => {
  test.each([
    [
      "US$150.00, an exact half, rounds up (banker's would give 21556)",
      15000,
      RATE,
      21557,
    ],
    ["5000, a half", 5000, RATE, 7186],
    ["6450", 6450, RATE, 9269],
    ["8150 (market)", 8150, RATE, 11712],
    ["0", 0, RATE, 0],
  ])("USD to CAD: %s", (_n, usd, rate, cad) => {
    expect(usdToCadCents(usd, rate)).toBe(cad);
  });

  test.each([
    ["CA$100.00", 10000, RATE, 6958],
    ["CA$77.60", 7760, RATE, 5400],
    ["CA$0.01 at 1.4371", 1, RATE, 1],
    ["CA$0.01 at 3.0 (then invalid)", 1, 30000, 0],
  ])("CAD to USD: %s", (_n, cad, rate, usd) => {
    expect(cadToUsdCents(cad, rate)).toBe(usd);
  });

  test("the drift the rule avoids: CA$100.00 to USD and back is 9999", () => {
    expect(usdToCadCents(cadToUsdCents(10000, RATE), RATE)).toBe(9999);
  });

  test("stability: every USD amount 1 to 99,999 to CAD and back at 1.4371 is unchanged", () => {
    for (let usd = 1; usd <= 99_999; usd++) {
      const back = cadToUsdCents(usdToCadCents(usd, RATE), RATE);
      if (back !== usd) throw new Error(`drift at ${usd}: ${back}`);
    }
  });

  test("below parity (0.5) an odd USD amount can drift one cent (Risk 2)", () => {
    expect(cadToUsdCents(usdToCadCents(1, 5000), 5000)).not.toBe(1);
  });
});

describe("roundHalfUp (T1)", () => {
  /** n / d half up with BigInt: the reference. */
  const reference = (n: number, d: number) => {
    const N = BigInt(n);
    const D = BigInt(d);
    return Number((BigInt(2) * N + D) / (BigInt(2) * D));
  };

  test("matches a BigInt reference for 10,000 random safe pairs", () => {
    let seed = 42;
    const next = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed;
    };
    for (let i = 0; i < 10_000; i++) {
      const n = (next() * 1000 + next()) % 3e11;
      const d = (next() % 30_000) + 1;
      expect(roundHalfUp(n, d)).toBe(reference(n, d));
    }
  });

  test("halves go up, below halves go down", () => {
    expect(roundHalfUp(5, 10)).toBe(1);
    expect(roundHalfUp(4, 10)).toBe(0);
    expect(roundHalfUp(15, 10)).toBe(2);
    expect(roundHalfUp(25, 10)).toBe(3);
  });

  test.each([
    ["a negative numerator", () => roundHalfUp(-1, 10)],
    ["a fractional numerator", () => roundHalfUp(1.5, 10)],
    ["NaN", () => roundHalfUp(Number.NaN, 10)],
    ["an unsafe numerator", () => roundHalfUp(2 ** 53, 10)],
    ["a zero denominator", () => roundHalfUp(1, 0)],
    ["a negative cents amount", () => usdToCadCents(-1, RATE)],
    ["fractional cents", () => cadToUsdCents(1.5, RATE)],
    ["a zero rate", () => cadToUsdCents(100, 0)],
    ["an unsafe product", () => usdToCadCents(2 ** 50, RATE)],
  ])("RangeError on %s", (_n, call) => {
    expect(call).toThrow(RangeError);
  });
});

test("the module imports nothing from react, next or @/app (S2.9d2)", () => {
  const source = readFileSync(path.join(__dirname, "convert.ts"), "utf8");
  const imports = [...source.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
  expect(imports).toEqual(["./consts"]);
});
