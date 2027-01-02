// S6.2 T1 to T4 and T13 (AC-1 to AC-4, AC-8; S6.2d1, S6.2d2, S6.2d5,
// S6.2d7): the aggregate over stored entries, in integer cents and integer
// basis points, its priced-row rule, its rounding, its bounds and its
// purity.
import {
  ALL_WAIT,
  BOUNDARY_4BP,
  BOUNDARY_5BP,
  BOUNDARY_764_ABOVE,
  BOUNDARY_764_BELOW,
  BOUNDARY_765_ABOVE,
  BOUNDARY_765_BELOW,
  CANONICAL,
  DOUBLE_ROUND,
  EQUAL_FAIR,
  HALF_BP_ABOVE,
  HALF_BP_BELOW,
  HUNDRED,
  LARGE,
  MIXED,
  NO_WAIT,
  ODD_CENTS,
  OVER_BOUND,
  summaryRow,
} from "@/lib/__fixtures__/list-summary";
import { RATE_MAX_E4 } from "@/lib/currency/consts";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, test } from "vitest";
import { aggregate, divHalfAway, isPriced, TOTAL_CENTS_MAX } from "./aggregate";
import { parseListEntry } from "./parse";
import type { ListEntry } from "./types";

const deepFreeze = (entries: readonly ListEntry[]) =>
  Object.freeze(entries.map((e) => Object.freeze({ ...e })));

describe("the canonical fixture (T1, AC-1)", () => {
  test("F6's pinned fixture: 5/1/2, 31200 against 33800, −769 bp, premium 2600, 8 of 8", () => {
    const input = deepFreeze(CANONICAL);
    const before = JSON.stringify(input);
    const summary = aggregate(input);
    expect(summary).toStrictEqual({
      counts: { buy: 5, fair: 1, wait: 2 },
      askingCents: 31200,
      marketCents: 33800,
      deltaBp: -769,
      waitCount: 2,
      waitPremiumCents: 2600,
      priced: 8,
      total: 8,
    });
    const values = [
      ...Object.values(summary!.counts),
      ...Object.values(summary!).filter((v) => typeof v === "number"),
    ];
    for (const v of values) expect(Number.isSafeInteger(v)).toBe(true);
    expect(JSON.stringify(input)).toBe(before);
  });

  test("every fixture entry passes parseListEntry", () => {
    for (const entry of [...CANONICAL, ...MIXED, ...HUNDRED, ...LARGE]) {
      expect(parseListEntry(entry)).toEqual(entry);
    }
  });
});

describe("the priced-row rule (T2, AC-2)", () => {
  test("MIXED: 3/1/2, 24520 against 25080, −223 bp, premium 2600, 6 of 8", () => {
    expect(aggregate(MIXED)).toStrictEqual({
      counts: { buy: 3, fair: 1, wait: 2 },
      askingCents: 24520,
      marketCents: 25080,
      deltaBp: -223,
      waitCount: 2,
      waitPremiumCents: 2600,
      priced: 6,
      total: 8,
    });
  });

  const base = CANONICAL.slice(0, 6);
  const baseSummary = aggregate(base)!;
  test.each<[string, ListEntry]>([
    [
      "an insufficient_data row",
      summaryRow(30, "insufficient_data", 3340, null),
    ],
    [
      "a foil-requested row applied normal",
      summaryRow(31, "buy", 3340, 4360, {
        requestedFinish: "foil",
        appliedFinish: "normal",
      }),
    ],
    [
      "a foil-requested row applied etched",
      summaryRow(32, "wait", 9000, 4360, {
        requestedFinish: "foil",
        appliedFinish: "etched",
      }),
    ],
    [
      "a buy row with marketPriceCents null",
      summaryRow(33, "buy", 3340, null, { deltaBp: -100 }),
    ],
  ])(
    "%s is excluded: totals unchanged, priced below total by 1",
    (_name, extra) => {
      expect(isPriced(extra)).toBe(false);
      expect(aggregate([...base, extra])).toStrictEqual({
        ...baseSummary,
        priced: baseSummary.priced,
        total: baseSummary.total + 1,
      });
    },
  );

  test("a low-confidence row and a week-old row are included and counted (S6.2d7)", () => {
    const low = summaryRow(40, "buy", 3340, 4360, { confidence: "low" });
    const stale = summaryRow(41, "buy", 3340, 4360, {
      evaluatedAt: "2026-12-06T12:00:00.000Z",
    });
    expect(isPriced(low)).toBe(true);
    expect(isPriced(stale)).toBe(true);
    const summary = aggregate([...base, low, stale])!;
    expect(summary.counts.buy).toBe(7);
    expect(summary.priced).toBe(8);
    expect(summary.total).toBe(8);
    expect(summary.askingCents).toBe(baseSummary.askingCents + 6680);
  });

  test("the stored per-row deltaBp is not read", () => {
    const tampered = CANONICAL.map((e) => ({ ...e, deltaBp: 999_999 }));
    expect(aggregate(tampered)).toStrictEqual(aggregate(CANONICAL));
  });
});

describe("rounding (T3, AC-4)", () => {
  test.each<[string, readonly ListEntry[], number]>([
    ["HALF_BP above", HALF_BP_ABOVE, 1],
    ["HALF_BP below", HALF_BP_BELOW, -1],
    ["BOUNDARY_765 above", BOUNDARY_765_ABOVE, 765],
    ["BOUNDARY_765 below", BOUNDARY_765_BELOW, -765],
    ["BOUNDARY_764 above", BOUNDARY_764_ABOVE, 764],
    ["BOUNDARY_764 below", BOUNDARY_764_BELOW, -764],
    ["BOUNDARY_5BP", BOUNDARY_5BP, 5],
    ["BOUNDARY_4BP", BOUNDARY_4BP, 4],
    ["DOUBLE_ROUND", DOUBLE_ROUND, 765],
    ["ODD_CENTS", ODD_CENTS, -3326],
    ["NO_WAIT", NO_WAIT, -2016],
    ["ALL_WAIT", ALL_WAIT, 3250],
  ])("%s: deltaBp %i", (_name, entries, expected) => {
    expect(aggregate(entries)!.deltaBp).toBe(expected);
  });

  test("EQUAL_FAIR: 0, never −0", () => {
    const summary = aggregate(EQUAL_FAIR)!;
    expect(Object.is(summary.deltaBp, 0)).toBe(true);
    expect(summary.askingCents).toBe(8000);
    expect(summary.marketCents).toBe(8000);
  });

  test("divHalfAway: half away from zero, exact, no −0", () => {
    expect(divHalfAway(5, 10)).toBe(1);
    expect(divHalfAway(-5, 10)).toBe(-1);
    expect(divHalfAway(4, 10)).toBe(0);
    expect(Object.is(divHalfAway(-4, 10), 0)).toBe(true);
    expect(divHalfAway(15, 10)).toBe(2);
    expect(divHalfAway(-15, 10)).toBe(-2);
    expect(divHalfAway(0, 7)).toBe(0);
  });

  test("a property sweep: 2,000 seeded random priced lists against a BigInt reference", () => {
    let seed = 0x5eed;
    const next = (max: number) => {
      seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
      return 1 + (seed % max);
    };
    const reference = (asking: bigint, market: bigint): number => {
      const n = BigInt(10_000) * (asking - market);
      const abs = n < BigInt(0) ? -n : n;
      const q = (BigInt(2) * abs + market) / (BigInt(2) * market);
      return q === BigInt(0) ? 0 : Number(n < BigInt(0) ? -q : q);
    };
    for (let run = 0; run < 2_000; run += 1) {
      const size = 2 + (next(20) - 1);
      const entries = Array.from({ length: size }, (_, i) => {
        const kind = (["buy", "fair", "wait"] as const)[next(3) - 1];
        return summaryRow(i, kind, next(10_000_000), next(10_000_000));
      });
      const summary = aggregate(entries)!;
      const asking = entries.reduce(
        (s, e) => s + BigInt(e.askingPriceCents),
        BigInt(0),
      );
      const market = entries.reduce(
        (s, e) => s + BigInt(e.marketPriceCents!),
        BigInt(0),
      );
      expect(BigInt(summary.askingCents)).toBe(asking);
      expect(BigInt(summary.marketCents)).toBe(market);
      expect(summary.deltaBp).toBe(reference(asking, market));
    }
  });

  test("aggregate.ts has no `/` outside divHalfAway and no Math.round, toFixed, parseFloat or Number(", () => {
    const source = readFileSync(path.join(__dirname, "aggregate.ts"), "utf8");
    const sf = ts.createSourceFile(
      "aggregate.ts",
      source,
      ts.ScriptTarget.Latest,
      true,
    );
    const slashes: string[] = [];
    const visit = (node: ts.Node, inHelper: boolean) => {
      const helper =
        inHelper ||
        (ts.isFunctionDeclaration(node) && node.name?.text === "divHalfAway");
      if (
        ts.isBinaryExpression(node) &&
        (node.operatorToken.kind === ts.SyntaxKind.SlashToken ||
          node.operatorToken.kind === ts.SyntaxKind.SlashEqualsToken) &&
        !helper
      ) {
        slashes.push(node.getText(sf));
      }
      ts.forEachChild(node, (child) => visit(child, helper));
    };
    visit(sf, false);
    expect(slashes).toEqual([]);
    const code = source.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");
    for (const banned of ["Math.round", "toFixed", "parseFloat", "Number("]) {
      expect(code, banned).not.toContain(banned);
    }
  });
});

describe("size and bounds (T4, AC-3, AC-4)", () => {
  test("HUNDRED: 100 rows, 104950 against 114950, −870 bp", () => {
    expect(aggregate(HUNDRED)).toMatchObject({
      counts: { buy: 100, fair: 0, wait: 0 },
      askingCents: 104_950,
      marketCents: 114_950,
      deltaBp: -870,
      priced: 100,
      total: 100,
    });
  });

  test("LARGE: 1,000,000,000 against 900,000,000, +1111 bp, premium 100,000,000", () => {
    expect(aggregate(LARGE)).toStrictEqual({
      counts: { buy: 0, fair: 0, wait: 100 },
      askingCents: 1_000_000_000,
      marketCents: 900_000_000,
      deltaBp: 1111,
      waitCount: 100,
      waitPremiumCents: 100_000_000,
      priced: 100,
      total: 100,
    });
  });

  test("OVER_BOUND returns null without throwing", () => {
    expect(() => aggregate(OVER_BOUND)).not.toThrow();
    expect(aggregate(OVER_BOUND)).toBeNull();
  });

  test("the bound keeps the delta's division and the CAD conversion safe", () => {
    expect(TOTAL_CENTS_MAX * RATE_MAX_E4).toBeLessThanOrEqual(
      Number.MAX_SAFE_INTEGER,
    );
    expect(2 * 10_000 * TOTAL_CENTS_MAX + TOTAL_CENTS_MAX).toBeLessThanOrEqual(
      Number.MAX_SAFE_INTEGER,
    );
  });

  test("an empty list and a single priced row: priced 0 and 1 (the caller hides the panel)", () => {
    expect(aggregate([])).toStrictEqual({
      counts: { buy: 0, fair: 0, wait: 0 },
      askingCents: 0,
      marketCents: 0,
      deltaBp: 0,
      waitCount: 0,
      waitPremiumCents: 0,
      priced: 0,
      total: 0,
    });
    expect(aggregate(CANONICAL.slice(0, 1))!.priced).toBe(1);
  });
});

describe("purity (T13, AC-8)", () => {
  const file = path.join(__dirname, "aggregate.ts");
  const source = readFileSync(file, "utf8");
  const sf = ts.createSourceFile(
    "aggregate.ts",
    source,
    ts.ScriptTarget.Latest,
    true,
  );

  test("every import declaration is type-only", () => {
    const imports = sf.statements.filter(ts.isImportDeclaration);
    expect(imports.length).toBeGreaterThan(0);
    for (const statement of imports) {
      const clause = statement.importClause;
      const typeOnly =
        clause !== undefined &&
        (clause.isTypeOnly ||
          (clause.name === undefined &&
            clause.namedBindings !== undefined &&
            ts.isNamedImports(clause.namedBindings) &&
            clause.namedBindings.elements.every((e) => e.isTypeOnly)));
      expect(typeOnly, statement.getText(sf)).toBe(true);
    }
  });

  test("no react, next, window, document, localStorage or Date reference", () => {
    const identifiers = new Set<string>();
    const visit = (node: ts.Node) => {
      if (ts.isIdentifier(node)) identifiers.add(node.text);
      if (ts.isStringLiteral(node)) identifiers.add(node.text);
      ts.forEachChild(node, visit);
    };
    visit(sf);
    for (const banned of [
      "react",
      "next",
      "window",
      "document",
      "localStorage",
      "Date",
    ]) {
      expect(identifiers.has(banned), banned).toBe(false);
    }
  });
});
