// S3.2 T5 (AC-4; S3.2d9, S3.2d11): the shock tooltip's signedX. Until S3.4
// the locked string's "7" was tied to shockWindowDays; S3.4 replaced that tie
// with the T9 plural guard. T16: every filled tooltip in the fixture matrix
// passes the forbidden-phrase lint.
// S3.4 T7 to T9 (AC-2, AC-3, AC-7; S3.4d1, S3.4d2, S3.4d8): the sentence
// prints the annotation's spanDays, never the window parameter, and says
// nothing about when ("last", "today").
import { SHOCK_NOTICE } from "@/lib/recommendation/copy";
import { computeTieredRecommendation } from "@/lib/recommendation/engine";
import {
  CANONICAL_FIXTURES,
  S3_2_FIXTURES,
  TIER2_DATA_EDGE_FIXTURES,
  TIER2_FIXTURES,
} from "@/lib/recommendation/fixtures";
import { findForbiddenPhrases } from "@/lib/recommendation/forbidden-phrases";
import { RECOMMENDATION_PARAMS } from "@/lib/recommendation/params";
import { describe, expect, test } from "vitest";
import { shockSignedX, shockTooltip } from "./shock-tooltip";

const MINUS = "−";

const annotation = (magnitude: number, spanDays = 7) =>
  ({ detected: true, magnitude, window: 7, spanDays }) as const;

describe("shockSignedX (S3.2d9)", () => {
  test.each([
    [45, "+45"],
    [-46.15384615384615, `${MINUS}46`],
    [155.52907530981886, "+156"],
    [35, "+35"],
    [-35, `${MINUS}35`],
    [35.5, "+36"],
    [-35.5, `${MINUS}36`],
    [85.71428571428571, "+86"],
    [-68.23899371069183, `${MINUS}68`],
  ])("magnitude %d gives %s (half away from zero)", (magnitude, signed) => {
    expect(shockSignedX(magnitude)).toBe(signed);
  });

  test("the minus is U+2212, never a hyphen", () => {
    expect(shockSignedX(-40)).not.toContain("-");
    expect(shockSignedX(-40).codePointAt(0)).toBe(0x2212);
  });
});

describe("shockTooltip (T5; S3.4 T7)", () => {
  test("fills SHOCK_NOTICE verbatim with the span", () => {
    expect(shockTooltip(annotation(45))).toBe("Price moved +45% over 7 days.");
    expect(shockTooltip(annotation(45, 9))).toBe(
      "Price moved +45% over 9 days.",
    );
    expect(shockTooltip(annotation(-46.15384615384615))).toBe(
      `Price moved ${MINUS}46% over 7 days.`,
    );
    expect(shockTooltip(annotation(155.52907530981886))).toBe(
      "Price moved +156% over 7 days.",
    );
  });

  test("the window parameter is never printed, only spanDays", () => {
    expect(
      shockTooltip({ detected: true, magnitude: 45, window: 7, spanDays: 9 }),
    ).toBe("Price moved +45% over 9 days.");
    expect(
      shockTooltip({ detected: true, magnitude: 45, window: 9, spanDays: 7 }),
    ).toBe("Price moved +45% over 7 days.");
  });

  test("T9: a shockWindowDays of 1 would print '1 days' (S3.4d8)", () => {
    expect(
      RECOMMENDATION_PARAMS.shockWindowDays,
      "a shockWindowDays of 1 would print '1 days': it needs a copy ruling",
    ).toBeGreaterThanOrEqual(2);
    expect(SHOCK_NOTICE).not.toMatch(/\d/);
  });

  test.each(
    [
      ...CANONICAL_FIXTURES,
      ...TIER2_FIXTURES,
      ...TIER2_DATA_EDGE_FIXTURES,
      ...S3_2_FIXTURES,
    ].map((f, i) => [`${i}:${f.name}`, f] as const),
  )(
    "%s: the filled sentence states the span and holds no forbidden phrase (T8)",
    (_name, f) => {
      const { tier1 } = computeTieredRecommendation(f.input, f.market);
      const shock = tier1.signals.shockAnnotation;
      if (shock === null) return;
      const text = shockTooltip(shock);
      expect(findForbiddenPhrases(text)).toEqual([]);
      const match = text.match(
        new RegExp(
          `^Price moved [+${MINUS}][1-9]\\d*% over ([1-9]\\d*) days\\.$`,
        ),
      );
      expect(match).not.toBeNull();
      expect(match![1]).toBe(String(shock.spanDays));
      expect(match![1]).not.toBe("1");
      for (const word of ["last", "today", "past", "this week"]) {
        expect(text).not.toContain(word);
      }
    },
  );
});
