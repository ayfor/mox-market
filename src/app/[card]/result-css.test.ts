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

describe("the shock annotation's rules (S3.2 T16; S3.2d9)", () => {
  test("every .mm-rec-shock rule uses tokens, never a literal colour", () => {
    const rules = extractRules(RESULT_CSS).filter((r) =>
      /mm-rec-shock/.test(r.selector),
    );
    expect(rules.map((r) => r.selector)).toEqual(
      expect.arrayContaining([
        ".mm-rec-shock",
        ".mm-rec-shock:focus-visible",
        ".mm-rec-shock::after",
      ]),
    );
    for (const rule of rules) {
      for (const { property, value } of rule.declarations) {
        expect(`${rule.selector} { ${property}: ${value} }`).not.toMatch(
          LITERAL_COLOUR,
        );
      }
    }
  });

  test("the tooltip shows on hover and on keyboard focus", () => {
    const shown = extractRules(RESULT_CSS).find(
      (r) =>
        /\.mm-rec-shock:hover::after/.test(r.selector) &&
        /\.mm-rec-shock:focus-visible::after/.test(r.selector),
    );
    expect(shown).toBeDefined();
    expect(shown?.declarations).toEqual(
      expect.arrayContaining([{ property: "visibility", value: "visible" }]),
    );
  });

  // S3.2 ADV UB-1: at 375 px the icon-centred bubble ran past the viewport
  // and .mm-app's overflow-x clipped the tooltip. On narrow screens the
  // bubble's containing block is the head (the icon is static), it starts
  // at the head's left edge, and its border box never outgrows the head.
  test("on narrow screens the bubble anchors to the head and stays inside it", () => {
    // S2.5 (AC-1): the narrow rules moved to the one mobile breakpoint.
    const NARROW = "@media (max-width: 767px)";
    const narrow = (selector: string) =>
      extractRules(RESULT_CSS)
        .filter(
          (r) =>
            r.selector === selector &&
            r.atRules.length === 1 &&
            r.atRules[0] === NARROW,
        )
        .flatMap((r) => r.declarations);
    expect(narrow(".mm-rec-head")).toEqual(
      expect.arrayContaining([{ property: "position", value: "relative" }]),
    );
    expect(narrow(".mm-rec-shock")).toEqual(
      expect.arrayContaining([{ property: "position", value: "static" }]),
    );
    expect(narrow(".mm-rec-shock::after")).toEqual(
      expect.arrayContaining([
        { property: "left", value: "0" },
        { property: "transform", value: "none" },
        { property: "box-sizing", value: "border-box" },
        { property: "max-width", value: "100%" },
      ]),
    );
    // The base rule keeps the icon-centred bubble for wide screens.
    expect(declarationsOf(RESULT_CSS, ".mm-rec-shock::after")).toEqual(
      expect.arrayContaining([
        { property: "transform", value: "translateX(-50%)" },
      ]),
    );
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
    expect(users).toEqual([
      ".mm-rec-panel",
      ".mm-stale-banner",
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
  // (e46ad55) rule text. S2.10 (S2.10d4) closes S2.6 R-1 with option (b):
  // the list gains exactly its two DESKTOP rules, the reserve and the art's
  // centring, and every other entry is unchanged.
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
          "gap: 32px",
          "align-items: start",
        ],
      ],
      ["", ".mm-card-art", ["width: 244px", "aspect-ratio: 488 / 680"]],
      [
        "",
        ".mm-card-image, .mm-card-art.mm-skeleton-block",
        ["border-radius: 4.75% / 3.5%"],
      ],
      [
        MOBILE,
        ".mm-result-grid",
        ["grid-template-columns: minmax(0, 1fr)", "gap: 16px"],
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
      [
        "@media (min-width: 1024px)",
        ".mm-result-grid",
        ["--mm-result-main-reserve: 612px"],
      ],
      ["@media (min-width: 1024px)", ".mm-card-art", ["align-self: center"]],
    ]);
  });
});

// --- S2.10 T1 (AC-1 to AC-4; S2.10d1 to S2.10d3): art centring ------------
describe("art centring (S2.10)", () => {
  const DESKTOP = "@media (min-width: 1024px)";
  const MOBILE = "@media (max-width: 767px)";
  /** A value with the space Prettier puts inside wrapped parentheses removed. */
  const tidy = (value: string) =>
    value.replace(/\(\s+/g, "(").replace(/\s+\)/g, ")");
  const rulesUnder = (atRules: string[]) =>
    extractRules(RESULT_CSS).filter(
      (r) => r.atRules.join("|") === atRules.join("|"),
    );

  test("DESKTOP holds exactly the reserve, the centred art, the column's min-heights and the panel's fill", () => {
    const rules = rulesUnder([DESKTOP]).map((r) => [
      r.selector.replace(/\s+/g, " ").trim(),
      r.declarations.map((d) => `${d.property}: ${tidy(d.value)}`),
    ]);
    expect(rules).toEqual([
      [".mm-result-grid", ["--mm-result-main-reserve: 612px"]],
      [".mm-card-art", ["align-self: center"]],
      [".mm-result-main", ["min-height: var(--mm-result-main-reserve)"]],
      [
        ".mm-skeleton .mm-result-main",
        [
          "min-height: max(var(--mm-result-main-reserve), var(--mm-skeleton-main-height, 0px))",
        ],
      ],
      [".mm-result-main > .mm-rec-panel", ["flex: 1 0 auto"]],
      [".mm-rec-panel > .mm-data-footer", ["margin-top: auto"]],
    ]);
  });

  // Critique S210-LS-1 and S2.10-SPEC-1 (PR #33): the reserve must cover
  // every panel the plan holds still. Natural .mm-result-main heights in px
  // at 1024 x 768, the narrowest DESKTOP width, where every panel is
  // tallest (harness, branch CSS with the column's min-height removed;
  // plan, Critique). "R2" is a two-line Tier-2 reason (primary clause, trend
  // clause, one caveat); "long" a two-line card name. The reserve is the
  // tallest rounded up, so it adds no space beyond the tallest it covers.
  test("the reserve covers every panel the plan holds still, at the narrowest desktop width", () => {
    const covered: Record<string, number> = {
      "buy, fair, wait": 549.94,
      "one chip line": 580.33,
      "two-line reason": 576.33,
      "two-line name": 575.13,
      "fallback notice": 604.13,
      "one chip line and a two-line reason": 606.72,
      "one chip line and a two-line name": 611.13,
    };
    const declared = rulesUnder([DESKTOP])
      .flatMap((r) => r.declarations)
      .find((d) => d.property === "--mm-result-main-reserve");
    const reserve = Number.parseFloat(declared?.value ?? "0");
    for (const [panel, height] of Object.entries(covered)) {
      expect(reserve, panel).toBeGreaterThanOrEqual(height);
    }
    expect(reserve).toBe(Math.ceil(Math.max(...Object.values(covered))));
  });

  test("no rule at the top level or under MOBILE names the reserve or the remembered height, or sets the column's min-height", () => {
    for (const atRules of [[], [MOBILE]]) {
      const hits = rulesUnder(atRules).flatMap((r) =>
        r.declarations
          .filter(
            (d) =>
              /--mm-result-main-reserve|--mm-skeleton-main-height/.test(
                `${d.property} ${d.value}`,
              ) ||
              (d.property === "min-height" &&
                /\.mm-result-main\b/.test(r.selector)),
          )
          .map((d) => `${r.selector} { ${d.property}: ${d.value} }`),
      );
      expect(hits, atRules.join("") || "top level").toEqual([]);
    }
  });

  test("the reserve and the remembered height appear under no other at-rule", () => {
    const elsewhere = extractRules(RESULT_CSS)
      .filter((r) => r.atRules.join("|") !== DESKTOP)
      .flatMap((r) => r.declarations)
      .filter((d) =>
        /--mm-result-main-reserve|--mm-skeleton-main-height/.test(
          `${d.property} ${d.value}`,
        ),
      );
    expect(elsewhere).toEqual([]);
  });
});
