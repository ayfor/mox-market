// The only conversion arithmetic (S2.9d2, S2.9d3): integer cents and an
// integer rate (CAD per USD times 10,000), rounded half up once at each
// boundary. Pure and client-safe: no React, no Next, no app import. No float
// touches money: the largest product, 10,000,000 cents × 30,000, is 3 × 10¹¹,
// far inside Number.MAX_SAFE_INTEGER, so every step is exact.
import { RATE_SCALE } from "./consts";

function assertCount(value: number, name: string, positive = false): void {
  if (!Number.isSafeInteger(value) || value < 0 || (positive && value === 0)) {
    throw new RangeError(
      `${name} must be a ${positive ? "positive" : "non-negative"} safe integer`,
    );
  }
}

/**
 * n / d rounded half up, for non-negative integers: floor((2n + d) / 2d).
 * Throws RangeError on a negative, fractional, NaN or unsafe input, or when
 * an intermediate would leave the safe range.
 */
export function roundHalfUp(n: number, d: number): number {
  assertCount(n, "numerator");
  assertCount(d, "denominator", true);
  const top = 2 * n + d;
  const bottom = 2 * d;
  if (!Number.isSafeInteger(top) || !Number.isSafeInteger(bottom)) {
    throw new RangeError("operands exceed the safe integer range");
  }
  return Math.floor(top / bottom);
}

/** n × m, refusing a product outside the safe integer range. */
function product(n: number, m: number): number {
  const result = n * m;
  if (!Number.isSafeInteger(result)) {
    throw new RangeError("product exceeds the safe integer range");
  }
  return result;
}

/** USD cents as CAD cents at `rateE4`, half up (the display boundary). */
export function usdToCadCents(usdCents: number, rateE4: number): number {
  assertCount(usdCents, "usdCents");
  assertCount(rateE4, "rateE4", true);
  return roundHalfUp(product(usdCents, rateE4), RATE_SCALE);
}

/** CAD cents as USD cents at `rateE4`, half up (the asking price boundary). */
export function cadToUsdCents(cadCents: number, rateE4: number): number {
  assertCount(cadCents, "cadCents");
  assertCount(rateE4, "rateE4", true);
  return roundHalfUp(product(cadCents, RATE_SCALE), rateE4);
}
