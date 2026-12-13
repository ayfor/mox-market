// S2.8 T1 (AC-1, AC-2, AC-3, AC-7; S2.8d6, S2.8d7): the price graph's model
// for every row of the plan's "Expected model values", worked by hand.
import { dailyHistory, flat, ramp } from "@/lib/recommendation/fixtures";
import type { PriceSnapshot } from "@/lib/recommendation/types";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  buildPriceGraph,
  PRICE_GRAPH_MIN_POINTS,
  PRICE_GRAPH_WINDOW_DAYS,
  type PriceGraphModel,
} from "./price-graph";

const AS_OF = "2026-10-10";
const RISING = dailyHistory(AS_OF, ramp(30, 5000, 50));
const FALLING = dailyHistory(AS_OF, ramp(30, 6450, -50));
const FLAT = dailyHistory(AS_OF, flat(30, 5917));
const row = (date: string, priceCents: number): PriceSnapshot => ({
  date,
  priceCents,
});
const GAPPY: PriceSnapshot[] = [
  row("2026-09-10", 5000),
  row("2026-09-11", 5050),
  row("2026-09-12", 5100),
  row("2026-09-13", 5150),
  row("2026-09-14", 5200),
  row("2026-09-20", 5300),
  row("2026-09-21", 5300),
  row("2026-09-22", 5300),
  row("2026-09-23", 5300),
  row("2026-09-24", 5300),
  row("2026-10-01", 5250),
  row("2026-10-05", 5100),
  row("2026-10-06", 5150),
  row("2026-10-07", 5200),
  row("2026-10-08", 5250),
  row("2026-10-09", 5300),
];
const TWO = [row("2026-10-08", 5900), row("2026-10-09", 5917)];
const SINGLE = [row("2026-10-09", 5917)];
const ASK_HIGH = 100000;
const ASK_LOW = 1;

type Graph = Extract<PriceGraphModel, { kind: "graph" }>;
const graph = (rows: readonly PriceSnapshot[], askingPriceCents: number) => {
  const model = buildPriceGraph({ rows, asOf: AS_OF, askingPriceCents });
  expect(model.kind).toBe("graph");
  return model as Graph;
};

interface Expected {
  name: string;
  rows: readonly PriceSnapshot[];
  asking: number;
  domain: [number, number];
  askingY: number;
  low: number;
  high: number;
  latest: number;
  first: string;
  last: string;
  segments: number[];
  dots: number[];
}

const EXPECTED: Expected[] = [
  {
    name: "RISING 5400",
    rows: RISING,
    asking: 5400,
    domain: [4855, 6595],
    askingY: 1195 / 1740,
    low: 5000,
    high: 6450,
    latest: 6450,
    first: "2026-09-10",
    last: "2026-10-09",
    segments: [30],
    dots: [],
  },
  {
    name: "FALLING 5400",
    rows: FALLING,
    asking: 5400,
    domain: [4855, 6595],
    askingY: 1195 / 1740,
    low: 5000,
    high: 6450,
    latest: 5000,
    first: "2026-09-10",
    last: "2026-10-09",
    segments: [30],
    dots: [],
  },
  {
    name: "FLAT 5917",
    rows: FLAT,
    asking: 5917,
    domain: [5325, 6509],
    askingY: 0.5,
    low: 5917,
    high: 5917,
    latest: 5917,
    first: "2026-09-10",
    last: "2026-10-09",
    segments: [30],
    dots: [],
  },
  {
    name: "GAPPY 5200",
    rows: GAPPY,
    asking: 5200,
    domain: [4970, 5330],
    askingY: 130 / 360,
    low: 5000,
    high: 5300,
    latest: 5300,
    first: "2026-09-10",
    last: "2026-10-09",
    segments: [5, 5, 5],
    dots: [21],
  },
  {
    name: "TWO 5400",
    rows: TWO,
    asking: 5400,
    domain: [5348, 5969],
    askingY: 569 / 621,
    low: 5900,
    high: 5917,
    latest: 5917,
    first: "2026-10-08",
    last: "2026-10-09",
    segments: [2],
    dots: [],
  },
  {
    name: "RISING ASK_HIGH",
    rows: RISING,
    asking: ASK_HIGH,
    domain: [0, 109500],
    askingY: 9500 / 109500,
    low: 5000,
    high: 6450,
    latest: 6450,
    first: "2026-09-10",
    last: "2026-10-09",
    segments: [30],
    dots: [],
  },
  {
    name: "RISING ASK_LOW",
    rows: RISING,
    asking: ASK_LOW,
    domain: [0, 7095],
    askingY: 7094 / 7095,
    low: 5000,
    high: 6450,
    latest: 6450,
    first: "2026-09-10",
    last: "2026-10-09",
    segments: [30],
    dots: [],
  },
];

describe("buildPriceGraph (S2.8 T1)", () => {
  test("constants: a 30-day window and a two-row minimum", () => {
    expect(PRICE_GRAPH_WINDOW_DAYS).toBe(30);
    expect(PRICE_GRAPH_MIN_POINTS).toBe(2);
  });

  test.each(EXPECTED.map((e) => [e.name, e] as const))(
    "%s: domain, asking y, low, high, latest, dates, segments and dots",
    (_name, e) => {
      const m = graph(e.rows, e.asking);
      expect([m.domainMinCents, m.domainMaxCents]).toEqual(e.domain);
      expect(m.askingY).toBeCloseTo(e.askingY, 10);
      expect(m.askingPriceCents).toBe(e.asking);
      expect([m.lowCents, m.highCents, m.latestCents]).toEqual([
        e.low,
        e.high,
        e.latest,
      ]);
      expect([m.firstDate, m.lastDate]).toEqual([e.first, e.last]);
      expect([m.startDate, m.endDate]).toEqual(["2026-09-10", "2026-10-10"]);
      expect(m.segments.map((s) => s.length)).toEqual(e.segments);
      expect(m.dots.map((d) => d.dayIndex)).toEqual(e.dots);
    },
  );

  test.each(EXPECTED.map((e) => [e.name, e] as const))(
    "%s: every vertex is a stored row at its day index / 30, nothing interpolated, all inside the plot",
    (_name, e) => {
      const m = graph(e.rows, e.asking);
      const vertices = [...m.segments.flat(), ...m.dots];
      expect(vertices).toHaveLength(e.rows.length);
      const stored = new Map(e.rows.map((r) => [r.date, r.priceCents]));
      for (const v of vertices) {
        expect(stored.get(v.date)).toBe(v.priceCents);
        const dayIndex =
          (Date.parse(`${v.date}T00:00:00Z`) -
            Date.parse("2026-09-10T00:00:00Z")) /
          86_400_000;
        expect(v.dayIndex).toBe(dayIndex);
        expect(v.x).toBe(dayIndex / 30);
        expect(v.y).toBeGreaterThanOrEqual(0);
        expect(v.y).toBeLessThanOrEqual(1);
      }
      expect(m.askingY).toBeGreaterThanOrEqual(0);
      expect(m.askingY).toBeLessThanOrEqual(1);
      // Each segment's dates are consecutive.
      for (const s of m.segments) {
        for (let i = 1; i < s.length; i++) {
          expect(s[i].dayIndex).toBe(s[i - 1].dayIndex + 1);
        }
      }
    },
  );

  test.each(EXPECTED.map((e) => [e.name, e] as const))(
    "%s: every vertex's y, lowY and highY are (domain max - cents) / span (critique S28-SPEC-1)",
    (_name, e) => {
      const m = graph(e.rows, e.asking);
      const [lo, hi] = e.domain;
      const yOf = (cents: number) => (hi - cents) / (hi - lo);
      for (const v of [...m.segments.flat(), ...m.dots]) {
        expect(v.y).toBeCloseTo(yOf(v.priceCents), 10);
      }
      expect(m.lowY).toBeCloseTo(yOf(e.low), 10);
      expect(m.highY).toBeCloseTo(yOf(e.high), 10);
      // 0 is the top: a higher price sits higher on the plot.
      expect(m.highY).toBeLessThanOrEqual(m.lowY);
    },
  );

  test("RISING's first point is at x 0 and its last at x 29 / 30", () => {
    const m = graph(RISING, 5400);
    expect(m.segments[0][0].x).toBe(0);
    expect(m.segments[0].at(-1)!.x).toBe(29 / 30);
  });

  test("ASK_HIGH's line is above every vertex, ASK_LOW's below every vertex (AC-2)", () => {
    const high = graph(RISING, ASK_HIGH);
    for (const v of high.segments.flat())
      expect(high.askingY).toBeLessThan(v.y);
    const low = graph(RISING, ASK_LOW);
    for (const v of low.segments.flat())
      expect(low.askingY).toBeGreaterThan(v.y);
  });

  test("every money field is an integer (AC-7)", () => {
    for (const e of EXPECTED) {
      const m = graph(e.rows, e.asking);
      for (const cents of [
        m.domainMinCents,
        m.domainMaxCents,
        m.askingPriceCents,
        m.lowCents,
        m.highCents,
        m.latestCents,
        ...m.segments.flat().map((v) => v.priceCents),
        ...m.dots.map((v) => v.priceCents),
      ]) {
        expect(Number.isInteger(cents), `${e.name} ${cents}`).toBe(true);
      }
    }
  });

  test.each([
    ["AS_OF − 31", row("2026-09-09", 1)],
    ["AS_OF + 1", row("2026-10-11", 1)],
    ["a malformed date", row("2026-9-1", 1)],
  ])(
    "a row dated %s is dropped: RISING plus it gives RISING's model",
    (_n, extra) => {
      const plain = graph(RISING, 5400);
      expect(graph([extra, ...RISING], 5400)).toEqual(plain);
      expect(graph([...RISING, extra], 5400)).toEqual(plain);
    },
  );

  test("SINGLE and EMPTY give the empty model (AC-4)", () => {
    for (const rows of [SINGLE, []]) {
      for (const asking of [5400, ASK_HIGH, ASK_LOW]) {
        expect(
          buildPriceGraph({ rows, asOf: AS_OF, askingPriceCents: asking }),
        ).toEqual({
          kind: "empty",
        });
      }
    }
  });

  test("the module imports nothing from react, next or @/app", () => {
    const source = readFileSync(path.join(__dirname, "price-graph.ts"), "utf8");
    const imports = [...source.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
    for (const spec of imports) {
      expect(spec).not.toMatch(/^(react|next)(\/|$)|^@\/app\//);
    }
  });
});

describe("buildPriceGraph never throws on a malformed row", () => {
  test("null, non-object, missing or non-integer fields and repeated dates are dropped", () => {
    const junk = [
      null,
      "2026-10-01",
      { date: "2026-10-02" },
      { priceCents: 5000 },
      { date: "2026-10-03", priceCents: 50.5 },
      { date: "2026-10-04", priceCents: -1 },
      { date: "2026-02-30", priceCents: 5000 },
      { date: RISING[0].date, priceCents: 1 },
    ] as unknown as PriceSnapshot[];
    expect(graph([...RISING, ...junk], 5400)).toEqual(graph(RISING, 5400));
  });
});
