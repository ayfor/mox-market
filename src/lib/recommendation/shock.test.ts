// S3.2 T4 (AC-4; S3.2d6, S3.2d7): F3's shock annotation. latest = the newest
// real window row; ref = the newest real window row at least
// shockWindowDays before latest; |move| ≥ shockMagnitudePct annotates and
// never changes the verdict. Expected values were computed independently of
// the engine (plan Test Manifest).
// S3.4 T1 to T3 (AC-1, AC-7; S3.4d4): spanDays is the UTC days between the
// two compared rows, latest.index − ref.index; an integer, at least
// shockWindowDays. Existing expectations gain spanDays and nothing else.
import { describe, expect, test } from "vitest";
import { computeTieredRecommendation, servedRecommendation } from "./engine";
import {
  CANONICAL_FIXTURES,
  canonicalFixture,
  FIXTURE_AS_OF,
  fixtureInput,
  fixtureMarket,
  flat,
  historyEndingAt,
  ramp,
  s32FixtureNamed,
  S3_2_FIXTURES,
  TIER2_DATA_EDGE_FIXTURES,
  TIER2_FIXTURES,
  type S3_2Fixture,
  type Tier2Fixture,
} from "./fixtures";
import { RECOMMENDATION_PARAMS } from "./params";
import { decimalRatio, shockAnnotationOf } from "./shock";
import type { Recommendation } from "./types";
import { readWindow } from "./window";

const tiersOf = (f: Pick<S3_2Fixture, "input" | "market">) =>
  computeTieredRecommendation(f.input, f.market);

/** One S3.1 data-edge fixture by name (S3.1 adversarial review). */
function dataEdge(name: string): Tier2Fixture {
  const found = TIER2_DATA_EDGE_FIXTURES.find((d) => d.name === name);
  if (!found) throw new Error(`no data-edge fixture named ${name}`);
  return found;
}

/** The window rows the engine reads for a fixture's market. */
const windowOf = (f: Pick<S3_2Fixture, "market">) =>
  readWindow(f.market.history, f.market.asOf, RECOMMENDATION_PARAMS.windowDays);

/**
 * S3.4 T2: the span of every case of the four fixture arrays whose Tier 1
 * annotation is not null, listed so a missing or extra case fails (plan
 * "What exists today": 10 cases at 7, SHOCK45-GAP at 9).
 */
const SPAN_DAYS: Readonly<Record<string, number>> = {
  "data:crash-ramp-30": 7,
  "s3.2:VOL30": 7,
  "s3.2:VOL30-low-first": 7,
  "s3.2:VOL30-STALE8": 7,
  "s3.2:SHOCK45": 7,
  "s3.2:SHOCK35": 7,
  "s3.2:SHOCK-35": 7,
  "s3.2:SHOCK45-GAP": 9,
  "s3.2:VOL30-90000-74993": 7,
  "s3.2:VOL30-90000-74992": 7,
  "s3.2:V-UNCLAMPED": 7,
};

/** Every case of the four fixture arrays, each under a unique name. */
const ALL_CASES: readonly {
  readonly name: string;
  readonly f: Pick<S3_2Fixture, "input" | "market">;
}[] = [
  ...CANONICAL_FIXTURES.map((f) => ({ name: `canonical:${f.name}`, f })),
  ...TIER2_FIXTURES.map((f) => ({ name: `tier2:${f.name}`, f })),
  ...TIER2_DATA_EDGE_FIXTURES.map((f) => ({ name: `data:${f.name}`, f })),
  ...S3_2_FIXTURES.map((f) => ({ name: `s3.2:${f.name}`, f })),
];

/** The cases whose served Tier 1 result carries an annotation. */
const ANNOTATED = ALL_CASES.filter(
  ({ f }) => tiersOf(f).tier1.signals.shockAnnotation !== null,
);

/** Milliseconds in one UTC day. */
const DAY_MS = 86_400_000;

/** A row's YYYY-MM-DD date as UTC midnight, in milliseconds. */
const utcMs = (date: string) => Date.parse(`${date}T00:00:00Z`);

/** The two rows shockAnnotationOf compares, read independently. */
function comparedRows(f: Pick<S3_2Fixture, "market">) {
  const rows = windowOf(f);
  const latest = rows.at(-1)!;
  const ref = rows.findLast(
    (r) => r.index <= latest.index - RECOMMENDATION_PARAMS.shockWindowDays,
  )!;
  return { latest, ref };
}

describe("spanDays, the real span of the move (S3.4 T1, T2, T3; AC-1, AC-7)", () => {
  test("T1: the span on the story's fixtures", () => {
    const of = (name: string) =>
      shockAnnotationOf(windowOf(s32FixtureNamed(name)), RECOMMENDATION_PARAMS);
    expect(of("SHOCK45")).toStrictEqual({
      detected: true,
      magnitude: 45,
      window: 7,
      spanDays: 7,
    });
    expect(of("SHOCK-35")).toStrictEqual({
      detected: true,
      magnitude: -35,
      window: 7,
      spanDays: 7,
    });
    expect(of("SHOCK35")).toStrictEqual({
      detected: true,
      magnitude: 35,
      window: 7,
      spanDays: 7,
    });
    expect(of("SHOCK45-GAP")).toStrictEqual({
      detected: true,
      magnitude: 45,
      window: 7,
      spanDays: 9,
    });
    const gap = comparedRows(s32FixtureNamed("SHOCK45-GAP"));
    expect([gap.ref.date, gap.latest.date]).toEqual([
      "2026-09-30",
      "2026-10-09",
    ]);
    // The stale case: latest is asOf − 8, so the span ends 2026-10-02.
    const stale = comparedRows(s32FixtureNamed("VOL30-STALE8"));
    expect([stale.ref.date, stale.latest.date]).toEqual([
      "2026-09-25",
      "2026-10-02",
    ]);
    expect(of("VOL30-STALE8")?.spanDays).toBe(7);
  });

  test("T2: the annotated cases are exactly SPAN_DAYS's", () => {
    expect(ANNOTATED.map((c) => c.name).sort()).toEqual(
      Object.keys(SPAN_DAYS).sort(),
    );
  });

  test.each(ANNOTATED.map((c) => [c.name, c.f] as const))(
    "T2, %s: spanDays is latest.index − ref.index, whole UTC days, at least shockWindowDays",
    (name, f) => {
      const shock = tiersOf(f).tier1.signals.shockAnnotation!;
      const { latest, ref } = comparedRows(f);
      expect(shock.spanDays).toBe(SPAN_DAYS[name]);
      expect(shock.spanDays).toBe(latest.index - ref.index);
      expect(Number.isInteger(shock.spanDays)).toBe(true);
      expect(shock.spanDays).toBeGreaterThanOrEqual(
        RECOMMENDATION_PARAMS.shockWindowDays,
      );
      expect(shock.spanDays).toBeLessThanOrEqual(
        RECOMMENDATION_PARAMS.windowDays - 1,
      );
      expect(shock.spanDays * DAY_MS).toBe(
        utcMs(latest.date) - utcMs(ref.date),
      );
      expect(
        shockAnnotationOf(windowOf(f), RECOMMENDATION_PARAMS),
      ).toStrictEqual(shock);
    },
  );

  test("T3a: ref missing at latest − 7 and present at − 8 gives spanDays 8", () => {
    // 10000 at asOf − 9, nothing at asOf − 8, 14500 at asOf − 1.
    const rows = readWindow(
      [...historyEndingAt([10000], 9), ...historyEndingAt([14500], 1)],
      FIXTURE_AS_OF,
      RECOMMENDATION_PARAMS.windowDays,
    );
    expect(shockAnnotationOf(rows, RECOMMENDATION_PARAMS)).toStrictEqual({
      detected: true,
      magnitude: 45,
      window: 7,
      spanDays: 8,
    });
  });

  test("T3b: two rows, index 0 and index 29, give spanDays 29, the widest a 30-date window allows", () => {
    const rows = readWindow(
      [
        ...historyEndingAt([10000], RECOMMENDATION_PARAMS.windowDays),
        ...historyEndingAt([14500], 1),
      ],
      FIXTURE_AS_OF,
      RECOMMENDATION_PARAMS.windowDays,
    );
    expect(rows.map((r) => r.index)).toEqual([0, 29]);
    expect(shockAnnotationOf(rows, RECOMMENDATION_PARAMS)).toStrictEqual({
      detected: true,
      magnitude: 45,
      window: 7,
      spanDays: 29,
    });
  });

  test("T3c: the span follows the rows under a tuned shockWindowDays", () => {
    expect(
      shockAnnotationOf(windowOf(s32FixtureNamed("SHOCK45")), {
        ...RECOMMENDATION_PARAMS,
        shockWindowDays: 8,
      }),
    ).toStrictEqual({ detected: true, magnitude: 45, window: 8, spanDays: 8 });
  });

  test("T3d: the 35.005 cases (one row at asOf − 8, seven at − 7 to − 1) span 7", () => {
    const params = { ...RECOMMENDATION_PARAMS, shockMagnitudePct: 35.005 };
    for (const latest of [1350050, 649950]) {
      const rows = readWindow(
        [
          ...historyEndingAt([1000000], 8),
          ...historyEndingAt(flat(7, latest), 1),
        ],
        FIXTURE_AS_OF,
        RECOMMENDATION_PARAMS.windowDays,
      );
      expect(shockAnnotationOf(rows, params)?.spanDays).toBe(7);
    }
  });

  test("T3e: canonical B under shockMagnitudePct 0: magnitude +0, spanDays 7", () => {
    const shock = shockAnnotationOf(windowOf(canonicalFixture("B")), {
      ...RECOMMENDATION_PARAMS,
      shockMagnitudePct: 0,
    });
    expect(Object.is(shock?.magnitude, 0)).toBe(true);
    expect(shock?.spanDays).toBe(7);
  });

  test("T3f: no ref, an empty window and an under-threshold move are still null", () => {
    expect(shockAnnotationOf([], RECOMMENDATION_PARAMS)).toBeNull();
    expect(
      shockAnnotationOf(
        windowOf(dataEdge("crash-ramp-7")),
        RECOMMENDATION_PARAMS,
      ),
    ).toBeNull();
    expect(
      shockAnnotationOf(
        windowOf(s32FixtureNamed("SHOCK34.99")),
        RECOMMENDATION_PARAMS,
      ),
    ).toBeNull();
  });
});

describe("shockAnnotationOf on the window rows (S3.2d6)", () => {
  test("SHOCK45: latest 14500 at asOf − 1, ref 10000 at asOf − 8, exactly +45", () => {
    const rows = windowOf(s32FixtureNamed("SHOCK45"));
    expect(rows.at(-1)).toMatchObject({
      date: "2026-10-09",
      priceCents: 14500,
    });
    expect(rows.find((r) => r.date === "2026-10-02")?.priceCents).toBe(10000);
    expect(shockAnnotationOf(rows, RECOMMENDATION_PARAMS)).toStrictEqual({
      detected: true,
      magnitude: 45,
      window: 7,
      spanDays: 7,
    });
  });

  test.each([
    ["SHOCK35", 35],
    ["SHOCK34.99", null],
    ["SHOCK-35", -35],
    ["SHOCK-34.99", null],
  ] as const)(
    "%s: the boundary is inclusive and exact (magnitude %s)",
    (name, magnitude) => {
      const shock = shockAnnotationOf(
        windowOf(s32FixtureNamed(name)),
        RECOMMENDATION_PARAMS,
      );
      if (magnitude === null) {
        expect(shock).toBeNull();
      } else {
        expect(shock).toStrictEqual({
          detected: true,
          magnitude,
          window: 7,
          spanDays: 7,
        });
        expect(shock?.magnitude).toBe(magnitude);
      }
    },
  );

  test("SHOCK45-GAP: no rows on asOf − 9 and − 8, so ref is asOf − 10; magnitude 45, span 9", () => {
    const rows = windowOf(s32FixtureNamed("SHOCK45-GAP"));
    expect(rows.map((r) => r.date)).not.toContain("2026-10-01");
    expect(rows.map((r) => r.date)).not.toContain("2026-10-02");
    expect(rows.map((r) => r.date)).toContain("2026-09-30");
    expect(shockAnnotationOf(rows, RECOMMENDATION_PARAMS)).toStrictEqual({
      detected: true,
      magnitude: 45,
      window: 7,
      spanDays: 9,
    });
  });

  test("crash-ramp-7: seven rows inside the last 7 days have no ref, so no annotation (−90%)", () => {
    const f = dataEdge("crash-ramp-7");
    const rows = windowOf(f);
    expect(rows).toHaveLength(7);
    expect(rows[0].priceCents).toBe(5000);
    expect(rows.at(-1)?.priceCents).toBe(500);
    expect(shockAnnotationOf(rows, RECOMMENDATION_PARAMS)).toBeNull();
    expect(tiersOf(f).tier1.signals.shockAnnotation).toBeNull();
  });

  test("an empty window has no annotation", () => {
    expect(shockAnnotationOf([], RECOMMENDATION_PARAMS)).toBeNull();
  });

  test("ref is the newest row at least shockWindowDays before latest, not the oldest", () => {
    // 10000 at asOf − 30, 12000 at asOf − 9, 14500 at asOf − 1: ref is
    // asOf − 9 (index 21 ≤ 29 − 7), a +20.8% move, so no annotation.
    const rows = readWindow(
      [
        ...historyEndingAt([10000], 30),
        ...historyEndingAt([12000], 9),
        ...historyEndingAt([14500], 1),
      ],
      FIXTURE_AS_OF,
      RECOMMENDATION_PARAMS.windowDays,
    );
    expect(shockAnnotationOf(rows, RECOMMENDATION_PARAMS)).toBeNull();
  });

  test("the latest is the newest real row, even when it is days before asOf − 1", () => {
    // VOL30-STALE8 ends at asOf − 8: latest 10595 (index 22), ref 5705 (15).
    const shock = shockAnnotationOf(
      windowOf(s32FixtureNamed("VOL30-STALE8")),
      RECOMMENDATION_PARAMS,
    );
    expect(shock?.magnitude).toBe(((10595 - 5705) * 100) / 5705);
  });

  test("window is shockWindowDays on every annotated fixture", () => {
    for (const f of S3_2_FIXTURES) {
      const shock = shockAnnotationOf(windowOf(f), RECOMMENDATION_PARAMS);
      if (shock === null) continue;
      expect(shock.window).toBe(RECOMMENDATION_PARAMS.shockWindowDays);
    }
  });

  // ADV TC-1: an annotation needs |move| ≥ 35%, so no default-params case
  // reaches 0. With shockMagnitudePct 0 a flat week annotates, and the
  // magnitude is exactly +0 (integer cents never give −0).
  test("a zero move under shockMagnitudePct 0 has magnitude exactly +0", () => {
    const rows = windowOf(canonicalFixture("B"));
    const shock = shockAnnotationOf(rows, {
      ...RECOMMENDATION_PARAMS,
      shockMagnitudePct: 0,
    });
    expect(shock).not.toBeNull();
    expect(Object.is(shock?.magnitude, 0)).toBe(true);
    expect(shock?.window).toBe(RECOMMENDATION_PARAMS.shockWindowDays);
    expect(shock?.spanDays).toBe(7);
  });

  // Codex P2 on PR #21: the threshold is compared at its configured
  // precision, not rounded to hundredths (35.005 once became 35.01).
  test("shockMagnitudePct 35.005 is applied exactly, not rounded to 35.01", () => {
    const params = { ...RECOMMENDATION_PARAMS, shockMagnitudePct: 35.005 };
    const rowsEnding = (latest: number) =>
      readWindow(
        [
          ...historyEndingAt([1000000], 8),
          ...historyEndingAt(flat(7, latest), 1),
        ],
        FIXTURE_AS_OF,
        RECOMMENDATION_PARAMS.windowDays,
      );
    expect(shockAnnotationOf(rowsEnding(1350050), params)).toStrictEqual({
      detected: true,
      magnitude: 35.005,
      window: 7,
      spanDays: 7,
    });
    expect(shockAnnotationOf(rowsEnding(1350049), params)).toBeNull();
    expect(shockAnnotationOf(rowsEnding(649950), params)).toStrictEqual({
      detected: true,
      magnitude: -35.005,
      window: 7,
      spanDays: 7,
    });
    expect(shockAnnotationOf(rowsEnding(649951), params)).toBeNull();
  });

  test("a threshold in exponent form (1e-7) is applied exactly, not rounded to 0", () => {
    const params = { ...RECOMMENDATION_PARAMS, shockMagnitudePct: 1e-7 };
    const rowsEnding = (latest: number) =>
      readWindow(
        [
          ...historyEndingAt([1000000000], 8),
          ...historyEndingAt(flat(7, latest), 1),
        ],
        FIXTURE_AS_OF,
        RECOMMENDATION_PARAMS.windowDays,
      );
    expect(shockAnnotationOf(rowsEnding(1000000001), params)).not.toBeNull();
    expect(shockAnnotationOf(rowsEnding(1000000000), params)).toBeNull();
  });

  test.each([
    [35, BigInt(35), BigInt(1)],
    [35.005, BigInt(35005), BigInt(1000)],
    [0.1, BigInt(1), BigInt(10)],
    [1e-7, BigInt(1), BigInt(10000000)],
    [1e21, BigInt(`1${"0".repeat(21)}`), BigInt(1)],
    [0, BigInt(0), BigInt(1)],
  ] as const)("decimalRatio(%s) is %s / %s", (x, num, den) => {
    expect(decimalRatio(x)).toStrictEqual({ num, den });
  });

  test("shockWindowDays and shockMagnitudePct come from params", () => {
    const rows = windowOf(s32FixtureNamed("SHOCK45"));
    expect(
      shockAnnotationOf(rows, {
        ...RECOMMENDATION_PARAMS,
        shockMagnitudePct: 46,
      }),
    ).toBeNull();
    // A 3-day window compares asOf − 1 with asOf − 4: both 14500.
    expect(
      shockAnnotationOf(rows, { ...RECOMMENDATION_PARAMS, shockWindowDays: 3 }),
    ).toBeNull();
    expect(
      shockAnnotationOf(rows, { ...RECOMMENDATION_PARAMS, shockWindowDays: 8 }),
    ).toStrictEqual({ detected: true, magnitude: 45, window: 8, spanDays: 8 });
  });
});

describe("the annotation through the engine (T4, AC-4)", () => {
  test("SHOCK45: the same annotation on tier1, tier2 and the served result; the verdict is the non-shock one", () => {
    const tiers = tiersOf(s32FixtureNamed("SHOCK45"));
    const expected = { detected: true, magnitude: 45, window: 7, spanDays: 7 };
    expect(tiers.tier1.signals.shockAnnotation).toStrictEqual(expected);
    expect(tiers.tier2?.signals.shockAnnotation).toStrictEqual(expected);
    expect(servedRecommendation(tiers).signals.shockAnnotation).toStrictEqual(
      expected,
    );

    expect(tiers.tier1.kind).toBe("fair");
    expect(tiers.tier1.confidence).toBe("high");
    expect(tiers.tier1.reason).toBe("At market price.");
    const t2 = tiers.tier2 as Recommendation;
    expect(t2.kind).toBe("fair");
    expect(t2.confidence).toBe("high");
    expect(t2.signals.buyThresholdPct).toBe(-3.83);
    expect(t2.signals.waitThresholdPct).toBe(11.48);
    expect(t2.signals.wideningFactor).toBeCloseTo(1.14829, 5);
    expect(t2.reason).toBe(
      "At market price; 30-day trend is rising 44%; price has been volatile (±17%).",
    );
  });

  test("control: shockMagnitudePct 46 removes the annotation and changes nothing else on either tier", () => {
    const f = s32FixtureNamed("SHOCK45");
    const shocked = tiersOf(f);
    const control = computeTieredRecommendation(f.input, f.market, {
      ...RECOMMENDATION_PARAMS,
      shockMagnitudePct: 46,
    });
    expect(control.tier1.signals.shockAnnotation).toBeNull();
    expect(control.tier2?.signals.shockAnnotation).toBeNull();
    const strip = (r: Recommendation | null) =>
      r === null
        ? null
        : { ...r, signals: { ...r.signals, shockAnnotation: null } };
    expect(strip(control.tier1)).toStrictEqual(strip(shocked.tier1));
    expect(strip(control.tier2)).toStrictEqual(strip(shocked.tier2));
  });

  test.each(["SHOCK45-no-market", "SHOCK-6-rows"])(
    "%s: insufficient_data carries no annotation (S3.2d7)",
    (name) => {
      const f = s32FixtureNamed(name);
      const { tier1, tier2 } = tiersOf(f);
      expect(tier1.kind).toBe("insufficient_data");
      expect(tier1.signals.shockAnnotation).toBeNull();
      expect(tier2).toBeNull();
      // The window itself would annotate: the null comes from the kind.
      expect(
        shockAnnotationOf(windowOf(f), RECOMMENDATION_PARAMS),
      ).not.toBeNull();
    },
  );

  test.each(S3_2_FIXTURES.map((f) => [f.name, f] as const))(
    "%s: the annotation matches the fixture table on both tiers",
    (_name, f) => {
      const { tier1, tier2 } = tiersOf(f);
      const expected =
        f.expected.shockMagnitude === null
          ? null
          : {
              detected: true,
              magnitude: f.expected.shockMagnitude,
              window: 7,
              spanDays: SPAN_DAYS[`s3.2:${f.name}`],
            };
      expect(tier1.signals.shockAnnotation).toStrictEqual(expected);
      if (tier2 !== null) {
        expect(tier2.signals.shockAnnotation).toStrictEqual(expected);
      }
    },
  );

  test("crash-ramp-30 annotates −68.24 (latest 505, ref 1590); crash-step-30 does not (the step is 10 days old)", () => {
    const named = dataEdge;
    expect(
      tiersOf(named("crash-ramp-30")).tier1.signals.shockAnnotation,
    ).toStrictEqual({
      detected: true,
      magnitude: ((505 - 1590) * 100) / 1590,
      window: 7,
      spanDays: 7,
    });
    expect(
      tiersOf(named("crash-step-30")).tier1.signals.shockAnnotation,
    ).toBeNull();
    expect(
      tiersOf(named("surge-ramp-30")).tier1.signals.shockAnnotation,
    ).toBeNull();
  });

  test("a shock never changes the kind: a +45% step at any asking price keeps Tier 1's band kind", () => {
    for (const asking of [10000, 13000, 14500, 16000]) {
      const market = fixtureMarket(14500, [
        ...flat(23, 10000),
        ...flat(7, 14500),
      ]);
      const flatControl = fixtureMarket(14500, flat(30, 14500));
      const shocked = computeTieredRecommendation(fixtureInput(asking), market);
      const control = computeTieredRecommendation(
        fixtureInput(asking),
        flatControl,
      );
      expect(shocked.tier1.signals.shockAnnotation).not.toBeNull();
      expect(control.tier1.signals.shockAnnotation).toBeNull();
      expect(shocked.tier1.kind).toBe(control.tier1.kind);
    }
  });

  test("a ramp's 7-day move is read from the rows, not the slope", () => {
    // 30 rows rising 100 a day from 10000: latest 12900, ref 12200 (+5.7%).
    const { tier1 } = computeTieredRecommendation(
      fixtureInput(12900),
      fixtureMarket(12900, ramp(30, 10000, 100)),
    );
    expect(tier1.signals.shockAnnotation).toBeNull();
  });
});
