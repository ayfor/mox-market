// S3.3 (F3 §UI "Annotation, not override"; C1.47 = A): the shock sentence as
// a visible line under the reason, not only on hover. T1 (AC-1), T2 and T3
// (AC-2), T4 (AC-3), T5 (AC-4), T6 (AC-4, AC-5, AC-8), T8 (AC-6) and T9
// (AC-8). Every evaluation goes through the real engine; the panel is a
// server component rendered by props (S2.1d9).
// S3.4 (AC-2, AC-3, AC-6, AC-9): the line states the real span, spanDays,
// as "Price moved {signedX}% over {n} days." (S3.4d1, S3.4d2). T10 is T2's
// table, T11 the stale case in T9, T13 the server HTML in T1b, T14 the
// one-copy scan in T3, whose pattern still catches the old wording.
import {
  MH2_12_ID,
  scryfallCard,
} from "@/lib/__fixtures__/esper-sentinel-prints";
import { KIND_LABELS } from "@/lib/copy/result-labels";
import type { Evaluation } from "@/lib/evaluation/build-evaluation";
import { shockTooltip } from "@/lib/evaluation/shock-tooltip";
import { SHOCK_NOTICE } from "@/lib/recommendation/copy";
import {
  computeRecommendation,
  computeTieredRecommendation,
  servedRecommendation,
} from "@/lib/recommendation/engine";
import {
  CANONICAL_FIXTURES,
  canonicalFixture,
  s32FixtureNamed,
  S3_2_FIXTURES,
  TIER2_DATA_EDGE_FIXTURES,
  TIER2_FIXTURES,
} from "@/lib/recommendation/fixtures";
import {
  RECOMMENDATION_PARAMS,
  type RecommendationParams,
} from "@/lib/recommendation/params";
import type {
  MarketSnapshot,
  RecommendationInput,
} from "@/lib/recommendation/types";
import { render, screen } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { describe, expect, test, vi } from "vitest";
import { ResultView } from "./result-view";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams("price=54"),
}));

// As result-view.test.tsx: a pending log never settles here.
vi.mock("./actions", () => ({
  logRecommendation: vi.fn(() => new Promise<never>(() => {})),
}));

const NOW = new Date("2026-10-10T12:00:00.000Z");
const PRINTING_ID = MH2_12_ID;
const MINUS = "−";
const TIER2_ON: RecommendationParams = {
  ...RECOMMENDATION_PARAMS,
  TIER2_ENABLED: true,
};

type OkEvaluation = Extract<Evaluation, { status: "ok" }>;

/**
 * An ok evaluation for a fixture's input and market, through the real
 * engine, exactly as the fixture defines them (no market is re-expressed,
 * so no fixture is skipped). Flag off unless `params` say otherwise.
 */
function evaluationOf(
  input: RecommendationInput,
  market: MarketSnapshot,
  params?: RecommendationParams,
): OkEvaluation {
  const tiers =
    params === undefined
      ? computeTieredRecommendation(input, market)
      : computeTieredRecommendation(input, market, params);
  const recommendation =
    params === undefined
      ? servedRecommendation(tiers)
      : computeRecommendation(input, market, params);
  const printing = scryfallCard({ id: MH2_12_ID });
  return {
    status: "ok",
    printing,
    selection: {
      options: [
        {
          id: PRINTING_ID,
          set: printing.set,
          set_name: printing.set_name,
          collector_number: printing.collector_number,
          finishes: ["normal", "foil"],
        },
      ],
      printingId: PRINTING_ID,
      offeredFinishes: ["normal", "foil"],
    },
    requestedFinish: input.finish,
    appliedFinish: market.appliedFinish,
    recommendation,
    tiers,
    latestSnapshotAt: market.latestSnapshotAt,
    historyUnavailable: false,
    syncStale: false,
    now: NOW,
    priceHistory: { asOf: market.asOf, rows: market.history },
    askingPriceCents: input.askingPriceCents,
  } as OkEvaluation;
}

const fromS32 = (name: string, params?: RecommendationParams) => {
  const f = s32FixtureNamed(name);
  return evaluationOf(f.input, f.market, params);
};

const panelOf = (container: HTMLElement) =>
  container.querySelector<HTMLElement>(".mm-rec-panel")!;

const NOTE = ".mm-rec-shock-note";

describe("the shock line is visible text (T1, AC-1)", () => {
  test("SHOCK45: a p under the panel holds the filled sentence, with nothing that hides or defers it", () => {
    const e = fromS32("SHOCK45");
    expect(e.recommendation.signals.shockAnnotation).not.toBeNull();
    const { container } = render(<ResultView evaluation={e} />);
    const panel = panelOf(container);
    const note = panel.querySelector(NOTE);
    expect(note).not.toBeNull();
    expect(note!.tagName).toBe("P");
    expect(note!.textContent).toBe("Price moved +45% over 7 days.");
    for (const attr of [
      "hidden",
      "aria-hidden",
      "title",
      "data-tooltip",
      "role",
      "tabindex",
    ]) {
      expect(note, attr).not.toHaveAttribute(attr);
    }
    expect(note!.closest(".mm-rec-head")).toBeNull();
    expect(note!.parentElement).toBe(panel);
    // The served result is unchanged (C1.47 = A).
    expect(panel.querySelector(".mm-rec-badge")).toHaveTextContent("Fair");
    expect(panel.querySelector(".mm-rec-chip")).toHaveTextContent(
      "High confidence",
    );
    expect(panel.querySelector(".mm-rec-reason")!.textContent).toBe(
      "At market price.",
    );
  });
});

describe("the line is the locked sentence, filled (T2, AC-2)", () => {
  test.each([
    ["SHOCK-35", `Price moved ${MINUS}35% over 7 days.`],
    ["SHOCK35", "Price moved +35% over 7 days."],
    ["VOL30", `Price moved ${MINUS}46% over 7 days.`],
    ["SHOCK45", "Price moved +45% over 7 days."],
    ["SHOCK45-GAP", "Price moved +45% over 9 days."],
  ])("%s reads %s", (name, text) => {
    const e = fromS32(name);
    const { container } = render(<ResultView evaluation={e} />);
    const line = container.querySelector(NOTE)!.textContent!;
    expect(line).toBe(text);
    expect(line).toBe(shockTooltip(e.recommendation.signals.shockAnnotation!));
  });

  test("a fall uses U+2212 at index 12", () => {
    const { container } = render(
      <ResultView evaluation={fromS32("SHOCK-35")} />,
    );
    const line = container.querySelector(NOTE)!.textContent!;
    expect(line.codePointAt(12)).toBe(0x2212);
  });
});

// --- T3: one copy of the sentence -------------------------------------------
const ROOT = path.resolve(__dirname, "..", "..", "..");
const toPosix = (p: string) => p.split(path.sep).join("/");

function sourceFiles(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      const rel = toPosix(path.join(dir, entry.name));
      if (entry.isDirectory()) {
        return entry.name === "node_modules" || rel === "src/generated"
          ? []
          : sourceFiles(rel);
      }
      return /\.tsx?$/.test(entry.name) &&
        !/\.(test|spec)(-d)?\.tsx?$/.test(entry.name) &&
        !entry.name.endsWith(".d.ts")
        ? [rel]
        : [];
    },
  );
}

/** String literals, template text and JSX text in a file; comments never count. */
function literalsIn(file: string, source: string): string[] {
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      found.push(node.text);
    } else if (ts.isJsxText(node)) {
      found.push(node.getText(sf));
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

const SENTENCE_PART = /Price moved|over the last 7 days|over \{n\} days/;

describe("one copy of the sentence (T3, AC-2)", () => {
  test("the only literal with the sentence under src/ is SHOCK_NOTICE in copy.ts", () => {
    const hits = sourceFiles("src").flatMap((file) =>
      literalsIn(file, readFileSync(path.join(ROOT, file), "utf8"))
        .filter((text) => SENTENCE_PART.test(text))
        .map((text) => `${file}: ${text}`),
    );
    expect(hits).toEqual([`src/lib/recommendation/copy.ts: ${SHOCK_NOTICE}`]);
    expect(hits).toEqual([
      "src/lib/recommendation/copy.ts: Price moved {signedX}% over {n} days.",
    ]);
  });

  test("self-test: literals and JSX text are caught, comments are not", () => {
    const sample = [
      "// Price moved in a comment",
      "/** over the last 7 days in JSDoc */",
      'export const a = "Price moved +1%";',
      "export const b = `x over the last 7 days`;",
      "export const C = () => <p>Price moved</p>;",
      'export const d = "moved {signedX}% over {n} days";',
    ].join("\n");
    expect(
      literalsIn("x.tsx", sample).filter((t) => SENTENCE_PART.test(t)),
    ).toEqual([
      "Price moved +1%",
      "x over the last 7 days",
      "Price moved",
      "moved {signedX}% over {n} days",
    ]);
  });
});

describe("no shock, no line and no gap (T4, AC-3)", () => {
  const canonicalA = () => {
    const f = canonicalFixture("A");
    return evaluationOf(f.input, f.market);
  };
  test.each([
    ["SHOCK34.99", () => fromS32("SHOCK34.99")],
    ["canonical A (flat)", canonicalA],
    ["insufficient_data (SHOCK-6-rows)", () => fromS32("SHOCK-6-rows")],
  ])("%s: no line, no icon, no empty paragraph", (_name, make) => {
    const e = make();
    expect(e.recommendation.signals.shockAnnotation).toBeNull();
    const { container } = render(<ResultView evaluation={e} />);
    const panel = panelOf(container);
    expect(panel.querySelector(NOTE)).toBeNull();
    expect(panel.querySelector(".mm-rec-shock")).toBeNull();
    expect(panel.textContent).not.toMatch(/Price moved/);
    // Without a log context the Disagree slot renders nothing, so the
    // actions row follows the reason, as on origin/main.
    expect(
      panel.querySelector(".mm-rec-reason")!.nextElementSibling,
    ).toHaveClass("mm-rec-actions");
    // No empty paragraph among the panel's own children (the actions row's
    // role="status" live regions are empty by design, S7.1, and not here).
    const empty = [...panel.querySelectorAll(":scope > p")].filter(
      (p) => p.textContent === "" && p.children.length === 0,
    );
    expect(empty).toEqual([]);
  });
});

describe("the line's position; the reason is untouched (T5, AC-4)", () => {
  const FOLLOWS = Node.DOCUMENT_POSITION_FOLLOWING;
  test.each([
    ["SHOCK45", undefined],
    ["VOL30-STALE8", undefined],
    ["VOL30-STALE8", TIER2_ON],
  ] as const)(
    "%s: directly under the reason, before the actions, disclaimer and tiles",
    (name, params) => {
      const e = fromS32(name, params);
      const { container } = render(<ResultView evaluation={e} />);
      const panel = panelOf(container);
      const reason = panel.querySelector(".mm-rec-reason")!;
      const note = panel.querySelector(NOTE)!;
      expect(reason.nextElementSibling).toBe(note);
      expect(
        panel.querySelector(".mm-rec-head")!.compareDocumentPosition(note) &
          FOLLOWS,
      ).toBeTruthy();
      for (const after of [
        ".mm-rec-actions",
        ".mm-rec-disclaimer",
        ".mm-rec-tiles",
      ]) {
        expect(
          note.compareDocumentPosition(panel.querySelector(after)!) & FOLLOWS,
          after,
        ).toBeTruthy();
      }
      // The reason p holds one text node, the served reason, and no element.
      expect(reason.children).toHaveLength(0);
      expect(reason.childNodes).toHaveLength(1);
      expect(reason.textContent).toBe(e.recommendation.reason);
    },
  );
});

describe("the full fixture matrix: reasons byte-identical, line iff annotation (T6; AC-4, AC-5, AC-8)", () => {
  const MATRIX = [
    ...CANONICAL_FIXTURES.map((f) => ["canonical", f] as const),
    ...TIER2_FIXTURES.map((f) => ["tier2", f] as const),
    ...TIER2_DATA_EDGE_FIXTURES.map((f) => ["tier2-edge", f] as const),
    ...S3_2_FIXTURES.map((f) => ["s3.2", f] as const),
  ];
  const CASES = MATRIX.flatMap(([set, f]) => [
    [`${set} ${f.name}, flag off`, f, undefined] as const,
    [`${set} ${f.name}, flag on`, f, TIER2_ON] as const,
  ]);

  test("the matrix covers every fixture under both flags", () => {
    expect(CASES.length).toBe(
      2 *
        (CANONICAL_FIXTURES.length +
          TIER2_FIXTURES.length +
          TIER2_DATA_EDGE_FIXTURES.length +
          S3_2_FIXTURES.length),
    );
    expect(
      CASES.some(([, , p]) => p !== undefined) &&
        CASES.some(([, f]) =>
          S3_2_FIXTURES.some(
            (s) => s.name === f.name && s.expected.shockMagnitude !== null,
          ),
        ),
    ).toBe(true);
  });

  test.each(CASES)("%s", (_name, f, params) => {
    const e = evaluationOf(f.input, f.market, params);
    const { kind, reason, signals } = e.recommendation;
    const { container } = render(<ResultView evaluation={e} />);
    const panel = panelOf(container);
    expect(panel.querySelector(".mm-rec-reason")!.textContent).toBe(reason);
    const badge = panel.querySelector(".mm-rec-badge");
    if (kind === "insufficient_data") {
      expect(badge).toBeNull();
    } else {
      expect(badge!.textContent).toBe(KIND_LABELS[kind]);
    }
    const note = panel.querySelector(NOTE);
    if (signals.shockAnnotation === null) {
      expect(note).toBeNull();
    } else {
      expect(note!.textContent).toBe(shockTooltip(signals.shockAnnotation));
    }
  });
});

describe("announced once (T8, AC-6)", () => {
  test("SHOCK45: one text match, no img named by it, the icon hidden and inert", () => {
    const { container } = render(
      <ResultView evaluation={fromS32("SHOCK45")} />,
    );
    expect(screen.getAllByText("Price moved +45% over 7 days.")).toHaveLength(
      1,
    );
    expect(screen.queryByRole("img", { name: /Price moved/ })).toBeNull();
    const icon = container.querySelector(".mm-rec-shock")!;
    expect(icon).toHaveAttribute("aria-hidden", "true");
    for (const attr of [
      "role",
      "aria-label",
      "title",
      "data-tooltip",
      "tabindex",
    ]) {
      expect(icon, attr).not.toHaveAttribute(attr);
    }
    for (const el of container.querySelectorAll("*")) {
      for (const attr of ["aria-label", "title", "data-tooltip"]) {
        expect(el.getAttribute(attr) ?? "", attr).not.toMatch(/Price moved/);
      }
    }
  });
});

describe("flag parity (T9, AC-8)", () => {
  // S3.4 T11 (AC-3; S3.4d5): VOL30-STALE8's newest row is asOf − 8, so the
  // compared rows are 2026-09-25 and 2026-10-02. "over 7 days." is that
  // span, and nothing says the move is recent.
  test.each([
    [
      "flag off: Tier 1 buy, medium",
      undefined,
      "Buy",
      "Medium confidence",
      "12% below market.",
    ],
    [
      "flag on: Tier 2 fair, low",
      TIER2_ON,
      "Fair",
      "Low confidence",
      "12% below market; latest price data is 8 days old.",
    ],
  ] as const)(
    "VOL30-STALE8, %s: the line and the icon render",
    (_n, params, badge, chip, reason) => {
      const e = fromS32("VOL30-STALE8", params);
      const { container } = render(<ResultView evaluation={e} />);
      const panel = panelOf(container);
      expect(panel.querySelector(".mm-rec-badge")).toHaveTextContent(badge);
      expect(panel.querySelector(".mm-rec-chip")).toHaveTextContent(chip);
      expect(panel.querySelector(".mm-rec-reason")!.textContent).toBe(reason);
      const line = panel.querySelector(NOTE)!.textContent!;
      expect(line).toBe("Price moved +86% over 7 days.");
      expect(e.recommendation.signals.shockAnnotation?.spanDays).toBe(7);
      expect(line).not.toContain("last");
      expect(line).not.toContain("today");
      expect(panel.querySelector(".mm-rec-shock")).toHaveTextContent("⚠️");
    },
  );
});

// S3.3 critique S33-COV-1 (T1b, AC-1, AC-7): the line is in the first server
// HTML. render() flushes effects inside act(), so a line revealed only after
// mount would pass every test above; renderToStaticMarkup runs no effects.
describe("the line is in the server HTML, before any script (T1b, AC-1, AC-7)", () => {
  test("SHOCK45: the filled sentence is the element right after the reason", () => {
    const html = renderToStaticMarkup(
      <ResultView evaluation={fromS32("SHOCK45")} />,
    );
    expect(html).toContain(
      '<p class="mm-rec-reason">At market price.</p><p class="mm-rec-shock-note">Price moved +45% over 7 days.</p>',
    );
    expect(html.split("mm-rec-shock-note").length - 1).toBe(1);
  });

  test("SHOCK45-GAP: the server HTML states the 9-day span", () => {
    const html = renderToStaticMarkup(
      <ResultView evaluation={fromS32("SHOCK45-GAP")} />,
    );
    expect(html).toContain(
      '<p class="mm-rec-shock-note">Price moved +45% over 9 days.</p>',
    );
  });

  test("SHOCK34.99: no line in the server HTML", () => {
    const html = renderToStaticMarkup(
      <ResultView evaluation={fromS32("SHOCK34.99")} />,
    );
    expect(html).toContain('class="mm-rec-reason"');
    expect(html).not.toContain("mm-rec-shock-note");
    expect(html).not.toContain("Price moved");
  });
});
