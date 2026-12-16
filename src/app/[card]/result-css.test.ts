// T12 (AC-2; C1.14 = A): each badge takes its verdict token and no literal
// colour, result.css never reaches the site footer, and evaluate.css keeps
// no verdict pill. S2.3's T15 (AC-12): the selector row's fixed geometry,
// shared by the controls and the skeleton, and whole-string classes; and
// the selector lists stay inside the row (ADV-4).
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, test } from "vitest";
import {
  extractAtRules,
  extractRules,
  FOOTER_SELECTOR,
  LITERAL_COLOUR,
  selectorsOf,
} from "../../../tests/helpers/site-footer-css";

const ROOT = path.resolve(__dirname, "..", "..", "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const RESULT_CSS = read("src/app/[card]/result.css");

function declarationsOf(css: string, selector: string) {
  const rules = extractRules(css).filter(
    (r) => r.atRules.length === 0 && r.selector === selector,
  );
  return rules.flatMap((r) => r.declarations);
}

describe("badge tokens (T12, C1.14 = A)", () => {
  test.each([
    ["buy", "--verdict-buy"],
    ["fair", "--verdict-fair"],
    ["wait", "--verdict-wait"],
  ])(".mm-rec-badge--%s takes var(%s) and no literal colour", (kind, token) => {
    const declarations = declarationsOf(RESULT_CSS, `.mm-rec-badge--${kind}`);
    expect(declarations.length).toBeGreaterThan(0);
    const background = declarations.find((d) => d.property === "background");
    expect(background?.value).toBe(`var(${token})`);
    for (const { property, value } of declarations) {
      expect(`${property}: ${value}`).not.toMatch(LITERAL_COLOUR);
    }
  });

  test("the literal-colour pattern catches literals and passes tokens", () => {
    for (const hit of [
      "#10b981",
      "rgb(16, 185, 129)",
      "rgba(0,0,0,.5)",
      "white",
      "hsl(1 2% 3%)",
    ]) {
      expect(hit).toMatch(LITERAL_COLOUR);
    }
    for (const miss of [
      "var(--verdict-buy)",
      "var(--mox-onyx)",
      "var(--fg-primary)",
    ]) {
      expect(miss).not.toMatch(LITERAL_COLOUR);
    }
  });

  test("no other rule colours a badge kind", () => {
    const kindRules = extractRules(RESULT_CSS).filter((r) =>
      /mm-rec-badge--/.test(r.selector),
    );
    expect(kindRules.map((r) => r.selector).sort()).toEqual([
      ".mm-rec-badge--buy",
      ".mm-rec-badge--fair",
      ".mm-rec-badge--wait",
    ]);
  });
});

// S3.3 (T10, T15; S3.3d3, S3.3d8): the ⚠️ is a decorative glyph with no
// tooltip, and the sentence is .mm-rec-shock-note under the reason. S3.2's
// "the tooltip shows on hover and on keyboard focus" and "on narrow screens
// the bubble anchors to the head and stays inside it" are replaced by the
// two negative tests below; the token test keeps its intent on the one rule.
describe("the shock annotation's rules (S3.2 T16; S3.2d9; S3.3)", () => {
  const NARROW = "@media (max-width: 767px)";

  test("every .mm-rec-shock rule uses tokens, never a literal colour", () => {
    const rules = extractRules(RESULT_CSS).filter((r) =>
      /mm-rec-shock(?!-note)/.test(r.selector),
    );
    expect(rules.map((r) => r.selector)).toEqual([".mm-rec-shock"]);
    for (const rule of rules) {
      for (const { property, value } of rule.declarations) {
        expect(`${rule.selector} { ${property}: ${value} }`).not.toMatch(
          LITERAL_COLOUR,
        );
      }
    }
  });

  test("the icon has no tooltip: no ::after, :hover or :focus-visible rule", () => {
    const selectors = extractRules(RESULT_CSS).map((r) => r.selector);
    for (const pattern of [
      /\.mm-rec-shock::after/,
      /\.mm-rec-shock:hover/,
      /\.mm-rec-shock:focus-visible/,
    ]) {
      expect(selectors.filter((s) => pattern.test(s))).toEqual([]);
    }
    expect(RESULT_CSS).not.toMatch(/attr\(data-tooltip\)/);
    // A decorative glyph: no help cursor, no positioning for a bubble.
    const base = declarationsOf(RESULT_CSS, ".mm-rec-shock").map(
      (d) => d.property,
    );
    expect(base).not.toContain("cursor");
    expect(base).not.toContain("position");
  });

  test("no narrow-screen shock rules remain", () => {
    const narrow = extractRules(RESULT_CSS).filter(
      (r) => r.atRules.includes(NARROW) && /mm-rec-shock/.test(r.selector),
    );
    expect(narrow.map((r) => r.selector)).toEqual([]);
    // The narrow head kept position: relative only to anchor the bubble.
    const narrowHead = extractRules(RESULT_CSS)
      .filter(
        (r) =>
          r.atRules.includes(NARROW) &&
          r.selector.split(",").some((s) => s.trim() === ".mm-rec-head"),
      )
      .flatMap((r) => r.declarations);
    expect(narrowHead.find((d) => d.property === "position")).toBeUndefined();
  });

  test(".mm-rec-shock-note is a caption line in the secondary colour, the same at every width (T10)", () => {
    const rules = extractRules(RESULT_CSS).filter((r) =>
      /mm-rec-shock-note/.test(r.selector),
    );
    expect(rules.map((r) => [r.atRules.join("|"), r.selector])).toEqual([
      ["", ".mm-rec-shock-note"],
    ]);
    expect(declarationsOf(RESULT_CSS, ".mm-rec-shock-note")).toEqual([
      { property: "margin", value: "0" },
      { property: "font", value: "var(--ts-caption)" },
      { property: "color", value: "var(--fg-secondary)" },
      { property: "overflow-wrap", value: "anywhere" },
    ]);
    for (const { property, value } of rules[0].declarations) {
      expect(`${property}: ${value}`).not.toMatch(LITERAL_COLOUR);
    }
    // Secondary to the reason, which keeps its heading type.
    expect(
      declarationsOf(RESULT_CSS, ".mm-rec-reason").find(
        (d) => d.property === "font",
      )?.value,
    ).toBe("var(--ts-h3)");
  });
});

// --- UI patch (2026-10-30): card corners and the decision panel's density --
describe("the card image's corners (R3/R4)", () => {
  const RADIUS = "4.75% / 3.5%";
  const baseDeclarations = (selector: string) =>
    extractRules(RESULT_CSS)
      .filter(
        (r) =>
          r.atRules.length === 0 &&
          r.selector.split(",").some((s) => s.trim() === selector),
      )
      .flatMap((r) => r.declarations);

  test("the image and the skeleton's image slot round to a physical card's corners", () => {
    for (const selector of [
      ".mm-card-image",
      ".mm-card-art.mm-skeleton-block",
    ]) {
      expect(baseDeclarations(selector), selector).toEqual(
        expect.arrayContaining([{ property: "border-radius", value: RADIUS }]),
      );
    }
  });

  test("the image stays uncropped and unfiltered: no object-fit, clip, mask, filter or overlay", () => {
    const rules = extractRules(RESULT_CSS).filter((r) =>
      /mm-card-(image|art)/.test(r.selector),
    );
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) {
      for (const { property } of rule.declarations) {
        expect(
          [
            "object-fit",
            "object-position",
            "clip-path",
            "mask",
            "mask-image",
            "filter",
            "mix-blend-mode",
            "opacity",
          ],
          `${rule.selector} { ${property} }`,
        ).not.toContain(property);
      }
      expect(rule.selector).not.toMatch(/::(before|after)/);
    }
    expect(
      baseDeclarations(".mm-card-image").find((d) => d.property === "height")
        ?.value,
    ).toBe("auto");
  });
});

describe("the decision panel's density", () => {
  const TOKENS_CSS = read("src/app/tokens.css");

  test("tokens.css defines --panel-base as an Onyx tint", () => {
    const root = extractRules(TOKENS_CSS)
      .filter((r) => r.selector === ":root")
      .flatMap((r) => r.declarations);
    const base = root.find((d) => d.property === "--panel-base")?.value;
    expect(base).toMatch(/^rgba\(12, 12, 12, 0\.\d+\)$/);
    expect(
      Number(/0\.\d+/.exec(base ?? "")?.[0] ?? "0"),
    ).toBeGreaterThanOrEqual(0.8);
  });

  // S2.6 T7 (S2.6d2, S2.6d3): the panel's literal layer stack moved into the
  // --glass-surface token, so the panel takes the token and the token holds
  // the old stack.
  test(".mm-rec-panel takes --glass-surface, which layers the strong glass tint over --panel-base, and keeps blur, stroke, radius and shadow", () => {
    const panel = declarationsOf(RESULT_CSS, ".mm-rec-panel").reduce<
      Record<string, string>
    >((all, d) => ({ ...all, [d.property]: d.value }), {});
    expect(panel.background).toBe("var(--glass-surface)");
    const root = extractRules(TOKENS_CSS)
      .filter((r) => r.selector === ":root")
      .flatMap((r) => r.declarations);
    expect(root.find((d) => d.property === "--glass-surface")?.value).toBe(
      "linear-gradient(var(--glass-fill-strong), var(--glass-fill-strong)), var(--panel-base)",
    );
    expect(panel["backdrop-filter"]).toBe("blur(var(--glass-blur))");
    expect(panel.border).toBe("1px solid var(--glass-stroke)");
    expect(panel["border-radius"]).toBe("var(--mox-radius-xl)");
    expect(panel["box-shadow"]).toBe("var(--shadow-panel)");
    expect(`background: ${panel.background}`).not.toMatch(LITERAL_COLOUR);
  });

  // S2.6 T7 (Deviation 4): UI patch #23 held --panel-base to the decision
  // panel alone; S2.6 AC-1 extends the dense treatment on purpose, to the
  // named dense surfaces only. The mobile skeleton's dock slot is not among
  // them (S2.7 owns skeleton styling).
  test("only the dense surfaces take --glass-surface or --panel-base", () => {
    const dense = (r: { declarations: { value: string }[] }) =>
      r.declarations.some((d) =>
        /--(glass-surface|panel-base)\b/.test(d.value),
      );
    const users = extractRules(RESULT_CSS)
      .filter((r) => r.atRules.length === 0 && dense(r))
      .map((r) => r.selector);
    // S2.8 (S2.8d4): the price graph is a glass panel like the decision panel.
    expect(users).toEqual([
      ".mm-rec-panel",
      ".mm-stale-banner",
      ".mm-price-graph",
      ".mm-result-message",
    ]);
    // S2.6 critique S26-SPEC-1: under any at-rule (MOBILE, short landscape,
    // reduced motion or a future one), no rule takes either, as UI patch
    // #23's guard checked every depth.
    const nested = extractRules(RESULT_CSS)
      .filter((r) => r.atRules.length > 0 && dense(r))
      .map((r) => `${r.atRules.join(" ")} ${r.selector}`);
    expect(nested).toEqual([]);
  });

  test("self-test: the at-any-depth guard catches the short-landscape dock", () => {
    const css = `@media (max-width: 767px) and (max-height: 500px) {
      .mm-skeleton[data-dock] .mm-skeleton-dock { background: var(--panel-base); }
    }`;
    const hits = extractRules(css).filter(
      (r) =>
        r.atRules.length > 0 &&
        r.declarations.some((d) =>
          /--(glass-surface|panel-base)\b/.test(d.value),
        ),
    );
    expect(hits).toHaveLength(1);
  });
});

describe("result.css never reaches the site footer (T12)", () => {
  test("no selector names footer or the site footer's class", () => {
    const selectors = selectorsOf(RESULT_CSS);
    expect(selectors.length).toBeGreaterThan(0);
    expect(selectors.filter((s) => FOOTER_SELECTOR.test(s))).toEqual([]);
    expect(RESULT_CSS).not.toMatch(/mm-site-footer/);
    expect(selectors.filter((s) => /(^|[\s>+~])footer\b/i.test(s))).toEqual([]);
  });
});

describe("evaluate.css (T12)", () => {
  const EVALUATE_CSS = read("src/app/evaluate/evaluate.css");

  test("keeps no .mm-pill, .mm-recent, .mm-stale or .mm-empty rule", () => {
    const selectors = selectorsOf(EVALUATE_CSS);
    expect(
      selectors.filter((s) => /\.mm-(pill|recent|stale|empty)/.test(s)),
    ).toEqual([]);
  });
});

// --- S2.3: selector geometry and whole-string classes -----------------------
const SELECTOR_CSS = read("src/components/selection-controls.css");

/** Every rule for `selector`, at any at-rule depth, with its at-rules. */
const rulesFor = (css: string, selector: string) =>
  extractRules(css).filter((r) =>
    r.selector.split(",").some((s) => s.trim() === selector),
  );

const pxOf = (value: string) => {
  const match = /^(\d+(?:\.\d+)?)px$/.exec(value.trim());
  return match === null ? null : Number(match[1]);
};

describe("the selector row's geometry (T15, AC-12)", () => {
  const base = (selector: string) =>
    declarationsOf(RESULT_CSS, selector).reduce<Record<string, string>>(
      (all, d) => ({ ...all, [d.property]: d.value }),
      {},
    );

  test(".mm-selector-row is a two-track grid with a fixed px height", () => {
    const row = base(".mm-selector-row");
    expect(row.display).toBe("grid");
    expect(row["grid-template-columns"]?.split(/\s+(?![^(]*\))/)).toHaveLength(
      2,
    );
    expect(pxOf(row.height ?? "")).toBeGreaterThan(0);
  });

  test(".mm-selector and .mm-skeleton-selector each fill their track (height: 100%)", () => {
    expect(base(".mm-selector").height).toBe("100%");
    expect(base(".mm-skeleton-selector").height).toBe("100%");
    expect(base(".mm-skeleton-selector").width).toBe("100%");
  });

  // S2.5 (AC-8, AC-9, AC-13): below 768 px the row is one 44 px flex line
  // (the printing chip and the finish toggles), not a two-track grid, so the
  // S2.3 invariant is split: desktop keeps two tracks and the 100% fills;
  // mobile is asserted on its own (critique S25-SPEC-4).
  test("no rule changes the controls' heights, and every grid row keeps two tracks", () => {
    const MOBILE = "@media (max-width: 767px)";
    const desktopRowHeight = base(".mm-selector-row").height;
    for (const [css, name] of [
      [RESULT_CSS, "result.css"],
      [SELECTOR_CSS, "selection-controls.css"],
    ] as const) {
      for (const selector of [
        ".mm-selector-row",
        ".mm-selector",
        ".mm-skeleton-selector",
      ]) {
        for (const rule of rulesFor(css, selector)) {
          const where = `${name} ${rule.atRules.join(" ")} ${selector}`;
          for (const { property, value } of rule.declarations) {
            expect(
              ["min-height", "max-height", "block-size"],
              where,
            ).not.toContain(property);
            if (property === "height") {
              const rowHeight = rule.atRules.includes(MOBILE)
                ? "44px"
                : desktopRowHeight;
              expect(value, where).toBe(
                selector === ".mm-selector-row" ? rowHeight : "100%",
              );
            }
            if (property === "grid-template-columns") {
              expect(value.split(/\s+(?![^(]*\))/), where).toHaveLength(2);
            }
          }
        }
      }
    }
  });

  test("below 768 px the row is a 44 px flex line and each control and skeleton slot in it is 44 px", () => {
    const MOBILE = "@media (max-width: 767px)";
    const mobileDecls = (css: string, selector: string) =>
      Object.fromEntries(
        rulesFor(css, selector)
          .filter((r) => r.atRules.includes(MOBILE))
          .flatMap((r) => r.declarations)
          .map((d) => [d.property, d.value]),
      );
    const row = mobileDecls(RESULT_CSS, ".mm-selector-row");
    expect(row.display).toBe("flex");
    expect(row.height).toBe("44px");
    expect(row["grid-template-columns"]).toBeUndefined();
    expect(
      mobileDecls(SELECTOR_CSS, ".mm-selector-row .mm-selector").height,
    ).toBe("44px");
    // The skeleton's slots keep the base 100% of the 44 px row.
    expect(base(".mm-skeleton-selector").height).toBe("100%");
    expect(
      mobileDecls(
        RESULT_CSS,
        ".mm-selector-row > .mm-skeleton-selector:first-child",
      ).height,
    ).toBeUndefined();
  });

  test("a control's label row, gap and 40 px button fill the row's height exactly", () => {
    const control = rulesFor(SELECTOR_CSS, ".mm-selector")
      .filter((r) => r.atRules.length === 0)
      .flatMap((r) => r.declarations);
    const get = (p: string) => control.find((d) => d.property === p)?.value;
    const rows = (get("grid-template-rows") ?? "").split(/\s+/).map(pxOf);
    expect(rows).toEqual([12, 40]);
    const gap = pxOf(get("row-gap") ?? "");
    expect(rows[0]! + gap! + rows[1]!).toBe(
      pxOf(base(".mm-selector-row").height!),
    );
    const button = rulesFor(SELECTOR_CSS, ".mm-selector-button")
      .filter((r) => r.atRules.length === 0)
      .flatMap((r) => r.declarations);
    expect(button.find((d) => d.property === "height")?.value).toBe("40px");
  });

  test("selection-controls.css takes tokens, no literal colour", () => {
    const COLOUR_PROPERTY =
      /color|background|border|outline|shadow|fill|stroke/;
    for (const rule of extractRules(SELECTOR_CSS)) {
      for (const { property, value } of rule.declarations) {
        if (!COLOUR_PROPERTY.test(property)) continue;
        expect(`${rule.selector} { ${property}: ${value} }`).not.toMatch(
          LITERAL_COLOUR,
        );
      }
    }
  });
});

describe("the selector lists stay inside the row (ADV-4)", () => {
  /** The last base (no at-rule) value of a property for a selector in a stylesheet. */
  const baseValue = (css: string, selector: string, property: string) =>
    rulesFor(css, selector)
      .filter((r) => r.atRules.length === 0)
      .flatMap((r) => r.declarations)
      .filter((d) => d.property === property)
      .at(-1)?.value;

  test("PrintingSelect's list is anchored to the row and spans both tracks", () => {
    expect(baseValue(RESULT_CSS, ".mm-selector-row", "position")).toBe(
      "relative",
    );
    expect(baseValue(SELECTOR_CSS, ".mm-selector", "position")).toBe(
      "relative",
    );
    expect(baseValue(SELECTOR_CSS, ".mm-selector--printing", "position")).toBe(
      "static",
    );
    // Equal specificity: the static rule must come after .mm-selector's.
    const order = extractRules(SELECTOR_CSS).map((r) => r.selector);
    expect(order.indexOf(".mm-selector--printing")).toBeGreaterThan(
      order.indexOf(".mm-selector"),
    );
    expect(baseValue(SELECTOR_CSS, ".mm-selector-options", "position")).toBe(
      "absolute",
    );
    expect(baseValue(SELECTOR_CSS, ".mm-selector-options", "left")).toBe("0");
    expect(
      baseValue(
        SELECTOR_CSS,
        ".mm-selector--printing .mm-selector-options",
        "right",
      ),
    ).toBe("0");
  });

  test("FinishSelect's list is aligned to the row's right edge", () => {
    const list = ".mm-selector--finish .mm-selector-options";
    expect(baseValue(SELECTOR_CSS, list, "left")).toBe("auto");
    expect(baseValue(SELECTOR_CSS, list, "right")).toBe("0");
  });

  test("a long option label wraps instead of running past the viewport", () => {
    expect(baseValue(SELECTOR_CSS, ".mm-selector-option", "white-space")).toBe(
      "normal",
    );
    expect(
      baseValue(SELECTOR_CSS, ".mm-selector-option", "overflow-wrap"),
    ).toBe("anywhere");
    for (const css of [RESULT_CSS, SELECTOR_CSS]) {
      for (const rule of extractRules(css).filter((r) =>
        /mm-selector-option\b(?!s)/.test(r.selector),
      )) {
        for (const { property, value } of rule.declarations) {
          if (property === "white-space") expect(value).not.toBe("nowrap");
        }
      }
    }
  });

  test("the selects carry the modifier classes the rules target", () => {
    expect(read("src/components/printing-select.tsx")).toMatch(
      /className="mm-selector mm-selector--printing"/,
    );
    expect(read("src/components/finish-select.tsx")).toMatch(
      /className="mm-selector mm-selector--finish"/,
    );
  });
});

/** The TSX files whose classes S2.3 writes. */
const SELECTOR_TSX = [
  "src/components/printing-select.tsx",
  "src/components/finish-select.tsx",
  "src/components/selection-controls.tsx",
  "src/components/select-chevron.tsx",
  "src/app/[card]/panel-skeleton.tsx",
];

/** Every className attribute that is not a plain string literal. */
function builtClassNames(file: string, source: string): string[] {
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxAttribute(node) && node.name.getText(sf) === "className") {
      const init = node.initializer;
      const plain =
        init !== undefined &&
        (ts.isStringLiteral(init) ||
          (ts.isJsxExpression(init) &&
            init.expression !== undefined &&
            ts.isStringLiteral(init.expression)));
      if (!plain) {
        const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
        found.push(`${file}:${line + 1} ${node.getText(sf)}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

describe("whole class strings only (T15; S2.4 ADV.1)", () => {
  test.each(SELECTOR_TSX)(
    "%s: every className is a plain string literal",
    (file) => {
      const source = read(file);
      expect(source).toMatch(/className=/);
      expect(builtClassNames(file, source)).toEqual([]);
    },
  );

  test("self-test: templates, concatenation and calls are flagged; plain strings are not", () => {
    const sample = [
      'export const A = () => <p className="mm-a mm-b" />;',
      'export const B = () => <p className={"mm-a"} />;',
      "export const C = () => <p className={`mm-a ${x}`} />;",
      'export const D = () => <p className={"mm-a " + x} />;',
      "export const E = () => <p className={clsx(a, b)} />;",
      "export const F = () => <p className={`mm-a`} />;",
      'export const G = () => <p className={x ? "a" : "b"} />;',
    ].join("\n");
    expect(
      builtClassNames("x.tsx", sample).map((f) => f.split(" ")[0]),
    ).toEqual(["x.tsx:3", "x.tsx:4", "x.tsx:5", "x.tsx:6", "x.tsx:7"]);
  });
});

// --- S2.7 T10 (AC-3, AC-7; S2.7d9): the selector slots hold the indicator ----
describe("the skeleton's selector slots (S2.7 T10)", () => {
  const MOBILE = "@media (max-width: 767px)";
  /** Declarations of `selector` under exactly `atRules`, last wins. */
  const under = (selector: string, atRules: string[] = []) =>
    extractRules(RESULT_CSS)
      .filter(
        (r) =>
          r.atRules.join("|") === atRules.join("|") &&
          r.selector.split(",").some((s) => s.trim() === selector),
      )
      .flatMap((r) => r.declarations)
      .reduce<Record<string, string>>(
        (all, d) => ({ ...all, [d.property]: d.value }),
        {},
      );

  test("the selector slots centre their indicator and stop pulsing", () => {
    const slot = under(".mm-skeleton-selector");
    expect(slot.display).toBe("grid");
    expect(slot["place-items"]).toBe("center");
    expect(slot.animation).toBe("none");
    expect(slot.width).toBe("100%");
    expect(slot.height).toBe("100%");
    // The rule comes after .mm-skeleton-block, so its animation: none wins.
    const order = extractRules(RESULT_CSS)
      .filter((r) => r.atRules.length === 0)
      .map((r) => r.selector);
    expect(order.indexOf(".mm-skeleton-selector")).toBeGreaterThan(
      order.indexOf(".mm-skeleton-block"),
    );
  });

  test("MOBILE keeps the chip pill and toggle slot sizes", () => {
    const first = under(
      ".mm-selector-row > .mm-skeleton-selector:first-child",
      [MOBILE],
    );
    expect(first.width).toBe("112px");
    expect(first["border-radius"]).toBe("999px");
    expect(
      under(".mm-selector-row > .mm-skeleton-selector:last-child", [MOBILE])
        .width,
    ).toBe("152px");
  });

  // The grid's columns and the art's sizing are exactly origin/main's
  // (e46ad55) rule text. S2.10 added two DESKTOP rules (the reserve and the
  // art's centring); S2.11 (T3, S2.11d2 to S2.11d4) removes them, gives the
  // grid its heading-above areas and 16 px row gap, and clears the areas
  // under MOBILE. The art's sizing and corners are unchanged.
  test("no rule changes the result grid's columns or the card art's sizing", () => {
    const rules = extractRules(RESULT_CSS)
      .filter((r) => /mm-result-grid|mm-card-art/.test(r.selector))
      .map((r) => [
        r.atRules.join("|"),
        r.selector.replace(/\s+/g, " ").trim(),
        r.declarations.map((d) => `${d.property}: ${d.value}`),
      ]);
    expect(rules).toEqual([
      [
        "",
        ".mm-result-grid",
        [
          "display: grid",
          "grid-template-columns: 244px minmax(0, 1fr)",
          'grid-template-areas: "heading heading" "art main"',
          "gap: 16px 32px",
          "align-items: start",
        ],
      ],
      ["", ".mm-result-grid > .mm-card-art", ["grid-area: art"]],
      ["", ".mm-result-grid > .mm-card-heading", ["grid-area: heading"]],
      ["", ".mm-result-grid > .mm-result-main", ["grid-area: main"]],
      ["", ".mm-card-art", ["width: 244px", "aspect-ratio: 488 / 680"]],
      [
        "",
        ".mm-card-image, .mm-card-art.mm-skeleton-block",
        ["border-radius: 4.75% / 3.5%"],
      ],
      [
        MOBILE,
        ".mm-result-grid",
        [
          "grid-template-columns: minmax(0, 1fr)",
          "grid-template-areas: none",
          "gap: 16px",
        ],
      ],
      [
        MOBILE,
        ".mm-result-grid > :is(.mm-card-art, .mm-card-heading, .mm-result-main)",
        ["grid-area: auto"],
      ],
      [MOBILE, ".mm-card-art", ["width: 220px", "justify-self: center"]],
      [
        MOBILE,
        '.mm-result[data-status="ok"] .mm-result-grid :is(a, button, input, [tabindex])',
        [
          "scroll-margin-bottom: calc(85px + max(12px, env(safe-area-inset-bottom)))",
        ],
      ],
      [
        "@media (max-width: 767px) and (max-height: 500px)",
        '.mm-result[data-status="ok"] .mm-result-grid :is(a, button, input, [tabindex])',
        ["scroll-margin-bottom: 0"],
      ],
    ]);
  });
});

// --- S2.11 T1 (AC-1, AC-2, AC-6; S2.11d2 to S2.11d4): heading above ------
const MOBILE_QUERY = "@media (max-width: 767px)";
/** A value with the space Prettier puts inside wrapped parentheses removed. */
const tidy = (value: string) =>
  value.replace(/\(\s+/g, "(").replace(/\s+\)/g, ")");
/** Declarations of `selector` under exactly `atRules`, in source order. */
const exactly = (selector: string, atRules: string[] = []) =>
  extractRules(RESULT_CSS)
    .filter(
      (r) =>
        r.atRules.join("|") === atRules.join("|") &&
        r.selector.replace(/\s+/g, " ").trim() === selector,
    )
    .flatMap((r) =>
      r.declarations.map((d) => `${d.property}: ${tidy(d.value)}`),
    );

describe("heading above the grid (S2.11)", () => {
  test("the grid puts the heading above, the art in column one and the column in column two", () => {
    expect(exactly(".mm-result-grid")).toEqual([
      "display: grid",
      "grid-template-columns: 244px minmax(0, 1fr)",
      'grid-template-areas: "heading heading" "art main"',
      "gap: 16px 32px",
      "align-items: start",
    ]);
    expect(exactly(".mm-result-grid > .mm-card-art")).toEqual([
      "grid-area: art",
    ]);
    expect(exactly(".mm-result-grid > .mm-card-heading")).toEqual([
      "grid-area: heading",
    ]);
    expect(exactly(".mm-result-grid > .mm-result-main")).toEqual([
      "grid-area: main",
    ]);
  });

  test("MOBILE clears the areas, so phones auto-place art, heading and column in DOM order", () => {
    expect(exactly(".mm-result-grid", [MOBILE_QUERY])).toEqual([
      "grid-template-columns: minmax(0, 1fr)",
      "grid-template-areas: none",
      "gap: 16px",
    ]);
    expect(
      exactly(
        ".mm-result-grid > :is(.mm-card-art, .mm-card-heading, .mm-result-main)",
        [MOBILE_QUERY],
      ),
    ).toEqual(["grid-area: auto"]);
  });
});

// --- S2.11 T2 (AC-3; S2.11d1, S2.11d8): S2.10's reserve and centring -------
// S2.10's describe "art centring (S2.10)" (its T1, T1b and the two scope
// tests) is deleted with the DESKTOP block it pinned.
describe("S2.10's reserve and centring are gone (S2.11)", () => {
  const all = extractRules(RESULT_CSS);
  const hits = (
    keep: (selector: string, property: string, value: string) => boolean,
  ) =>
    all.flatMap((r) =>
      r.declarations
        .filter((d) => keep(r.selector, d.property, d.value))
        .map((d) =>
          `${r.atRules.join(" ")} ${r.selector} { ${d.property}: ${d.value} }`.trim(),
        ),
    );

  test("no rule at any depth names the reserve or the remembered column height", () => {
    expect(
      hits((_s, p, v) =>
        /--mm-result-main-reserve|--mm-skeleton-main-height/.test(`${p} ${v}`),
      ),
    ).toEqual([]);
  });

  test("result.css has no (min-width: 1024px) query", () => {
    expect(
      extractAtRules(RESULT_CSS).filter((a) => /min-width:\s*1024px/.test(a)),
    ).toEqual([]);
  });

  test("the column, the panel and the data footer take their content's height", () => {
    expect(
      hits((sel, p) => /\.mm-result-main\b/.test(sel) && p === "min-height"),
    ).toEqual([]);
    expect(
      hits(
        (sel, p) =>
          /\.mm-rec-panel\b/.test(sel) &&
          /^(flex|flex-grow|min-height)$/.test(p),
      ),
    ).toEqual([]);
    expect(
      hits((sel, p) => /\.mm-data-footer\b/.test(sel) && p === "margin-top"),
    ).toEqual([]);
  });
});

// --- S2.11 T6 (AC-4, AC-6; S2.11d5): the skeleton's heading ---------------
describe("the skeleton's heading matches the landed one (S2.11)", () => {
  const TOKENS = read("src/app/tokens.css");
  /** font-size x line-height of a `--ts-*` font shorthand in tokens.css. */
  const lineBox = (token: string) => {
    const match = new RegExp(
      `${token}:\\s*\\d+\\s+(\\d+(?:\\.\\d+)?)px\\s*/\\s*(\\d+(?:\\.\\d+)?)\\b`,
    ).exec(TOKENS);
    expect(match, token).not.toBeNull();
    return Math.round(Number(match![1]) * Number(match![2]) * 100) / 100;
  };
  const one = (selector: string, atRules: string[] = []) =>
    Object.fromEntries(
      exactly(selector, atRules).map((d) => {
        const at = d.indexOf(": ");
        return [d.slice(0, at), d.slice(at + 2)];
      }),
    );

  test("the chip line shows from 768 px as a 240 px pill; the dock slot stays hidden", () => {
    const chips = one(".mm-skeleton-chips");
    expect(chips.display).toBe("block");
    expect(chips.width).toBe("240px");
    expect(chips["border-radius"]).toBe("999px");
    expect(one(".mm-skeleton-dock").display).toBe("none");
  });

  test("the heading's bars take the landed line boxes, derived from the tokens", () => {
    const title = one(".mm-card-heading > .mm-skeleton-title");
    const line = one(".mm-card-heading > .mm-skeleton-line");
    expect(lineBox("--ts-h2")).toBe(30.8);
    expect(lineBox("--ts-body")).toBe(19.6);
    expect(title.height).toBe(`${lineBox("--ts-h2")}px`);
    expect(title["max-width"]).toBe("420px");
    expect(line.height).toBe(`${lineBox("--ts-body")}px`);
    expect(line["max-width"]).toBe("320px");
  });

  test("the skeleton's heading takes the remembered heading height", () => {
    expect(exactly(".mm-skeleton .mm-card-heading")).toEqual([
      "min-height: max(64px, var(--mm-skeleton-heading-height, 0px))",
    ]);
  });

  test("MOBILE keeps the phone skeleton's bars, chip line and heading", () => {
    const title = one(".mm-card-heading > .mm-skeleton-title", [MOBILE_QUERY]);
    const line = one(".mm-card-heading > .mm-skeleton-line", [MOBILE_QUERY]);
    expect(title.height).toBe("32px");
    expect(title["max-width"]).toBe("none");
    expect(line.height).toBe("20px");
    expect(line.width).toBe("70%");
    expect(line["max-width"]).toBe("none");
    expect(exactly(".mm-skeleton .mm-card-heading", [MOBILE_QUERY])).toEqual([
      "min-height: 0",
    ]);
    const chips = one(".mm-skeleton-chips", [MOBILE_QUERY]);
    expect(chips.display).toBe("block");
    expect(chips.width).toBe("50%");
  });

  // Critique S211-LS-1: after an error, invalid or miss panel the skeleton
  // reserves the first load's one chip line from 768 px, so a Retry that
  // lands on a card with chips keeps the art still. Phones reserve none
  // after such a panel, as on origin/main (S2.5d12), so MOBILE hides it.
  test("the wide-only chip line shows from 768 px and is hidden under MOBILE (critique S211-LS-1)", () => {
    expect(exactly(".mm-skeleton-chips--wide-only")).toEqual([]);
    expect(
      exactly(".mm-skeleton-chips.mm-skeleton-chips--wide-only", [
        MOBILE_QUERY,
      ]),
    ).toEqual(["display: none"]);
  });
});

// --- S2.8 T6 (AC-6, AC-8; S2.8d5, S2.8d10, S2.8d15): the price graph -------
describe("price graph (S2.8)", () => {
  const graphRules = () =>
    extractRules(RESULT_CSS).filter((r) => /mm-price-graph/.test(r.selector));
  const asMap = (lines: string[]) =>
    Object.fromEntries(
      lines.map((line) => {
        const colon = line.indexOf(":");
        return [line.slice(0, colon), line.slice(colon + 1).trim()];
      }),
    );

  test(".mm-price-graph is 240 px tall, with the decision panel's glass", () => {
    const panel = asMap(exactly(".mm-price-graph"));
    expect(panel.height).toBe("240px");
    expect(panel.background).toBe("var(--glass-surface)");
    expect(panel.border).toBe("1px solid var(--glass-stroke)");
    expect(panel["border-radius"]).toBe("var(--mox-radius-xl)");
    expect(panel["backdrop-filter"]).toBe("blur(var(--glass-blur))");
    const rec = asMap(exactly(".mm-rec-panel"));
    for (const property of [
      "background",
      "border",
      "border-radius",
      "backdrop-filter",
    ]) {
      expect(panel[property], property).toBe(rec[property]);
    }
  });

  test("under exactly MOBILE it takes the sheet's bleed, top hairline and top corners (S2.8d15)", () => {
    const graph = asMap(exactly(".mm-price-graph", [MOBILE_QUERY]));
    const sheet = asMap(exactly(".mm-rec-panel", [MOBILE_QUERY]));
    expect(graph.margin).toBe(sheet.margin);
    expect(graph["border-width"]).toBe("1px 0 0");
    expect(graph["border-radius"]).toBe("24px 24px 0 0");
    expect(sheet["border-width"]).toBe("1px 0 0");
    expect(sheet["border-radius"]).toBe("24px 24px 0 0");
  });

  test("the series is neutral; the asking line and its label are Sapphire, dashed", () => {
    expect(asMap(exactly(".mm-price-graph-series")).stroke).toBe(
      "var(--fg-primary)",
    );
    expect(asMap(exactly(".mm-price-graph-dot")).stroke).toBe(
      "var(--fg-primary)",
    );
    const ask = asMap(exactly(".mm-price-graph-ask"));
    expect(ask.stroke).toBe("var(--mox-sapphire-bright)");
    expect(ask["stroke-dasharray"]).toMatch(/^\d+ \d+$/);
    expect(asMap(exactly(".mm-price-graph-legend")).color).toBe(
      "var(--mox-sapphire-bright)",
    );
    const swatch = asMap(exactly(".mm-price-graph-ask-swatch"));
    expect(swatch.stroke).toBe(ask.stroke);
    expect(swatch["stroke-dasharray"]).toBe(ask["stroke-dasharray"]);
  });

  // Critique A11Y-LAYOUT-1: labels sit beside the data, never over it. The
  // plot and the date axis are inset by the gutter; a price label is placed
  // to the left of the plot's box, and no label has a chip to hide rows.
  test("price labels sit in a gutter left of the plot, with no background (critique A11Y-LAYOUT-1)", () => {
    const plot = asMap(exactly(".mm-price-graph-plot"));
    expect(plot.margin).toBe("8px 0 0 calc(var(--mm-graph-gutter, 8ch) + 8px)");
    expect(asMap(exactly(".mm-price-graph-axis"))["margin-left"]).toBe(
      "calc(var(--mm-graph-gutter, 8ch) + 8px)",
    );
    const label = asMap(exactly(".mm-price-graph-label"));
    expect(label.position).toBe("absolute");
    expect(label.right).toBe("calc(100% + 8px)");
    expect(label.left).toBeUndefined();
    for (const rule of graphRules().filter((r) =>
      /label|legend/.test(r.selector),
    )) {
      for (const { property } of rule.declarations) {
        expect(property, rule.selector).not.toMatch(/^background/);
      }
    }
  });

  test("every colour in a graph rule is a token, never Emerald, Ruby or a verdict colour", () => {
    const rules = graphRules();
    expect(rules.length).toBeGreaterThan(5);
    const PAINT =
      /^(color|fill|stroke|background|background-color|border|border-color)$/;
    for (const rule of rules) {
      for (const { property, value } of rule.declarations) {
        const where = `${rule.atRules.join(" ")} ${rule.selector} { ${property}: ${value} }`;
        if (PAINT.test(property)) {
          expect(value, where).not.toMatch(LITERAL_COLOUR);
          if (
            /^(color|fill|stroke|background|background-color)$/.test(property)
          ) {
            expect(value, where).toMatch(
              /^(var\(--[\w-]+\)|none|currentColor|transparent)$/,
            );
          }
        }
        expect(value, where).not.toMatch(
          /--(mox-emerald|verdict-buy|mox-ruby|mox-ruby-bright|verdict-wait)\b/,
        );
      }
    }
  });

  test("no graph rule clips, caps height or places itself on the grid", () => {
    for (const rule of graphRules()) {
      for (const { property } of rule.declarations) {
        expect(
          /^(overflow|overflow-x|overflow-y|max-height|grid-column|grid-area|grid-row)$/.test(
            property,
          ),
          `${rule.selector} { ${property} }`,
        ).toBe(false);
      }
    }
  });

  test("the skeleton placeholder sets no height of its own: it inherits 240 px", () => {
    const skeleton = extractRules(RESULT_CSS).filter(
      (r) =>
        r.selector.replace(/\s+/g, " ").trim() ===
        ".mm-skeleton .mm-price-graph",
    );
    expect(skeleton.length).toBeGreaterThan(0);
    for (const rule of skeleton) {
      for (const { property } of rule.declarations) {
        expect(property).not.toMatch(/height/);
      }
    }
    // Only .mm-price-graph itself sets a fixed height.
    const sized = graphRules()
      .filter((r) =>
        r.declarations.some(
          (d) => d.property === "height" && /px\b/.test(d.value),
        ),
      )
      .map((r) => `${r.atRules.join("|")} ${r.selector}`);
    expect(sized).toEqual([" .mm-price-graph"]);
  });
});
