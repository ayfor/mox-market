// S2.5 T1 (AC-1) and the CSS halves of T4 to T17: the phone layouts' CSS
// contract. One narrow breakpoint, (max-width: 767px), in every stylesheet
// the three routes load (S2.5d2); 960 px stays for the entry form's 768 to
// 960 px wrap (Deviation 2), and the dock's short-landscape rule adds a
// height feature (Deviation 5). Each presentation CSS chooses (S2.5d3) is
// shown in MOBILE and hidden at 768 px and up, or the reverse. jsdom loads
// no CSS, so these read the files with the at-rule aware reader S2.2 built.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  extractAtRules,
  extractRules,
} from "../../tests/helpers/site-footer-css";

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

const MOBILE = "@media (max-width: 767px)";
// The landing's stacked layout covers 768 px too (critique RL-1): its scaled
// desktop grid is clipped there, so the form is unreachable.
const LANDING_STACK = "@media (max-width: 768px)";
const SHORT_LANDSCAPE = "@media (max-width: 767px) and (max-height: 500px)";
const WRAP_960 = "@media (max-width: 960px)";
// S2.9 (critique S29-A11Y-1, Deviation 17): with the currency selector in the
// right group, 768 to 1023 px shows the CTA's short text, so the group fits
// its 1fr column and never draws over the tablist. Desktop-only, so the
// phone layout keeps its one breakpoint.
const NAV_SELECTOR_NARROW = "@media (min-width: 768px) and (max-width: 1023px)";

const FILES = {
  landing: "src/app/landing.css",
  result: "src/app/[card]/result.css",
  evaluate: "src/app/evaluate/evaluate.css",
  nav: "src/components/nav-bar.css",
  entry: "src/components/entry-form.css",
  selection: "src/components/selection-controls.css",
  footer: "src/components/site-footer.css",
  chips: "src/components/category-chips.css",
  set: "src/components/set-select.css",
  combobox: "src/components/card-combobox.css",
  dock: "src/components/price-dock.css",
} as const;
const CSS = Object.fromEntries(
  Object.entries(FILES).map(([k, f]) => [k, read(f)]),
) as Record<keyof typeof FILES, string>;

/** The declarations of `selector` (one of a rule's selector list, exactly) under exactly `atRules`, last wins. */
function declared(
  css: string,
  selector: string,
  atRules: string[] = [],
): Record<string, string> {
  return extractRules(css)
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
}
const mobile = (css: string, selector: string) =>
  declared(css, selector, [MOBILE]);
const desktop = (css: string, selector: string) => declared(css, selector);
const landing = (selector: string) =>
  declared(CSS.landing, selector, [LANDING_STACK]);

describe("one breakpoint (T1, AC-1)", () => {
  // S2.11 (T5) removed S2.10's (min-width: 1024px) art centring, so the
  // result route is back to MOBILE and the short-landscape dock.
  test("every width query in the eleven stylesheets is (max-width: 767px), but the 960 px wrap, the short-landscape dock and the selector's narrow-desktop CTA", () => {
    const allowed: Record<string, string[]> = {
      [FILES.entry]: [WRAP_960],
      [FILES.landing]: [LANDING_STACK],
      [FILES.result]: [SHORT_LANDSCAPE],
      [FILES.dock]: [SHORT_LANDSCAPE],
      [FILES.nav]: [NAV_SELECTOR_NARROW],
    };
    for (const [key, file] of Object.entries(FILES)) {
      const widthQueries = extractAtRules(CSS[key as keyof typeof FILES])
        .filter((at) => /^@media\b/.test(at) && /width/.test(at))
        .map((at) => at.replace(/\s+/g, " "));
      for (const at of widthQueries) {
        expect([MOBILE, ...(allowed[file] ?? [])], `${file}: ${at}`).toContain(
          at,
        );
      }
    }
  });

  test("no stylesheet keeps a 760, 768 or 480 px at-rule, but the landing's stack (RL-1) and the selector's narrow-desktop CTA (S29-A11Y-1)", () => {
    for (const [key, file] of Object.entries(FILES)) {
      for (const at of extractAtRules(CSS[key as keyof typeof FILES])) {
        if (key === "landing" && at.replace(/\s+/g, " ") === LANDING_STACK)
          continue;
        if (key === "nav" && at.replace(/\s+/g, " ") === NAV_SELECTOR_NARROW)
          continue;
        expect(at, file).not.toMatch(/\b(760|768|480)px\b/);
      }
    }
  });

  test("the landing stacks at 768 px too, so its form is reachable there (critique RL-1)", () => {
    const queries = extractAtRules(CSS.landing).map((a) =>
      a.replace(/\s+/g, " "),
    );
    expect(queries).toContain(LANDING_STACK);
    expect(queries).not.toContain(MOBILE);
  });

  test("every animated skeleton part stops under prefers-reduced-motion (critique A11Y-3)", () => {
    const reduced = extractRules(CSS.result)
      .filter((r) =>
        r.atRules.includes("@media (prefers-reduced-motion: reduce)"),
      )
      .flatMap((r) => r.selector.split(",").map((s) => s.trim()));
    const animated = extractRules(CSS.result)
      .filter((r) =>
        r.declarations.some(
          (d) =>
            d.property === "animation" && /mm-skeleton-pulse/.test(d.value),
        ),
      )
      .flatMap((r) => r.selector.split(",").map((s) => s.trim()));
    expect(animated.length).toBeGreaterThan(0);
    for (const selector of animated)
      expect(reduced, selector).toContain(selector);
  });

  // Critique S211-A11Y-RM-1: naming a selector in the reduced-motion block is
  // not enough. An equal-specificity rule that sets the animation later in
  // the file wins the cascade, so the block must come after every such rule.
  test("the reduced-motion rule for each animated part comes after every rule that animates it (critique S211-A11Y-RM-1)", () => {
    const rules = extractRules(CSS.result);
    const REDUCED = "@media (prefers-reduced-motion: reduce)";
    const names = (selector: string) =>
      selector.split(",").map((s) => s.trim());
    const lastIndex = (pick: (rule: (typeof rules)[number]) => boolean) =>
      rules.reduce((last, rule, i) => (pick(rule) ? i : last), -1);
    const animated = new Set(
      rules
        .filter((r) =>
          r.declarations.some(
            (d) =>
              d.property === "animation" && /mm-skeleton-pulse/.test(d.value),
          ),
        )
        .flatMap((r) => names(r.selector)),
    );
    expect(animated.size).toBeGreaterThan(0);
    for (const selector of animated) {
      const lastAnimating = lastIndex(
        (r) =>
          !r.atRules.includes(REDUCED) &&
          names(r.selector).includes(selector) &&
          r.declarations.some((d) => d.property === "animation"),
      );
      const lastReduced = lastIndex(
        (r) =>
          r.atRules.includes(REDUCED) && names(r.selector).includes(selector),
      );
      expect(lastReduced, selector).toBeGreaterThan(lastAnimating);
    }
  });

  test("the skeleton's prefers-reduced-motion rule is untouched", () => {
    const reduced = declared(CSS.result, ".mm-skeleton-block", [
      "@media (prefers-reduced-motion: reduce)",
    ]);
    expect(reduced.animation).toBe("none");
  });

  test("each story file has a MOBILE block (the landing its 768 px stack)", () => {
    expect(
      extractAtRules(CSS.landing).map((a) => a.replace(/\s+/g, " ")),
    ).toContain(LANDING_STACK);
    for (const key of [
      "result",
      "evaluate",
      "nav",
      "entry",
      "selection",
      "chips",
      "dock",
      "set",
      "combobox",
    ] as const) {
      expect(
        extractAtRules(CSS[key]).map((a) => a.replace(/\s+/g, " ")),
        FILES[key],
      ).toContain(MOBILE);
    }
  });
});

describe("touch and input sizing (T4, AC-3)", () => {
  test("text inputs compute to 16 px below 768 px", () => {
    expect(mobile(CSS.entry, ".mm-input")["font-size"]).toBe("16px");
    expect(landing(".landing-form-input")["font-size"]).toBe("16px");
    expect(mobile(CSS.dock, ".mm-price-dock-input").font).toMatch(/\b16px\//);
  });

  test.each([
    [FILES.selection, ".mm-selector--printing .mm-selector-button"],
    [FILES.selection, ".mm-finish-toggle"],
    [FILES.nav, ".mm-nav-menu-btn"],
    [FILES.nav, ".mm-nav-cta"],
    [FILES.result, ".mm-retry-btn"],
    [FILES.dock, ".mm-price-dock-btn"],
  ])("%s %s is at least 44 px tall", (file, selector) => {
    const css = read(file);
    expect(mobile(css, selector)["min-height"]).toBe("44px");
  });

  test("the printing sheet's options are 48 px rows", () => {
    expect(
      mobile(CSS.selection, ".mm-selector--printing .mm-selector-option")[
        "min-height"
      ],
    ).toBe("48px");
  });

  // S3.3 (T15; S3.3d3): the shock mark is decorative, not a control, so its
  // 44 px hit area went with its tooltip; its base box stays 28 px.
  test("the category chip takes a 44 px hit area in 28 px of layout; the shock mark is not interactive (S2.5d16, S3.3d3)", () => {
    const chip = mobile(CSS.chips, ".mm-category-chip");
    expect(chip.height).toBe("44px");
    expect(chip["margin-block"]).toBe("-8px");
    expect(chip["padding-block"]).toBe("8px");
    expect(mobile(CSS.result, ".mm-rec-shock")).toEqual({});
    expect(declared(CSS.result, ".mm-rec-shock").height).toBe("28px");
  });

  test("the footer's inline link takes block padding, which moves no line", () => {
    expect(mobile(CSS.footer, ".mm-site-footer-link")["padding-block"]).toBe(
      "14px",
    );
  });
});

describe("Landing A (T5, AC-4)", () => {
  test("one column; panels drop the aspect ratio and the fixed height; no scale", () => {
    expect(landing(".landing-grid")["grid-template-columns"]).toBe(
      "minmax(0, 1fr)",
    );
    expect(landing(".landing-grid").transform).toBe("none");
    const panel = landing(".landing-panel");
    expect(panel["aspect-ratio"]).toBe("auto");
    expect(panel.height).toBe("auto");
  });

  test.each([
    ".landing-iso-gem-wrap",
    ".landing-dots-vert",
    ".landing-dots-horiz",
    ".landing-deco-plus-left",
    ".landing-dark-deco-plus",
    ".landing-deco-diamond",
    ".landing-deco-diamond-text",
    ".landing-divider-top",
  ])("%s is hidden", (selector) => {
    expect(landing(selector).display).toBe("none");
  });

  test.each([
    ".landing-wordmark",
    ".landing-tagline",
    ".landing-hex-gem",
    ".landing-ruby-band",
    ".landing-ruby-question",
    ".landing-dark-section",
    ".landing-prompt",
    ".landing-form-set-label",
    ".landing-form-messages",
  ])("%s is static (in flow)", (selector) => {
    expect(landing(selector).position).toBe("static");
  });

  test("the breaks hide, so the designed lines reflow with spaces", () => {
    expect(landing(".landing-prompt br").display).toBe("none");
    expect(landing(".landing-ruby-question br").display).toBe("none");
  });
});

describe("Evaluate A (T6, AC-5)", () => {
  test("the hex mark is 72 px beside the text and the headline wraps", () => {
    const hex = mobile(CSS.evaluate, ".mm-hero-hex");
    expect(hex.width).toBe("72px");
    expect(hex.height).toBe("72px");
    expect(mobile(CSS.evaluate, ".mm-hero-headline")["white-space"]).toBe(
      "normal",
    );
    // Beside: the hero stays a row (its desktop flex direction).
    expect(mobile(CSS.evaluate, ".mm-hero")["flex-direction"]).toBeUndefined();
  });

  test("the form stacks every field full width and the button is 100% × 48 px", () => {
    expect(mobile(CSS.entry, ".mm-form-row")["flex-direction"]).toBe("column");
    for (const field of [
      ".mm-field",
      ".mm-field--grow",
      ".mm-field--set",
      ".mm-field--price",
      ".mm-field--btn",
    ]) {
      expect(mobile(CSS.entry, field).width, field).toBe("100%");
    }
    const button = mobile(CSS.entry, ".mm-evaluate-btn");
    expect(button.width).toBe("100%");
    expect(button.height).toBe("48px");
  });
});

describe("top bar and menu (T8, AC-7)", () => {
  test("below 768 px: a 56 px bar, the tablist hidden, a 44 × 44 menu button, the short CTA shown", () => {
    expect(mobile(CSS.nav, ".mm-nav").height).toBe("56px");
    expect(mobile(CSS.nav, ".mm-nav-links").display).toBe("none");
    expect(mobile(CSS.nav, ".mm-nav-cta-long").display).toBe("none");
    expect(mobile(CSS.nav, ".mm-nav-cta-short").display).toBe("inline");
    const menu = mobile(CSS.nav, ".mm-nav-menu-btn");
    expect(menu.display).toBe("inline-flex");
    expect(menu.width).toBe("44px");
    expect(menu.height).toBe("44px");
  });

  test("at 768 px and up the menu button and the short CTA are hidden", () => {
    expect(desktop(CSS.nav, ".mm-nav-menu-btn").display).toBe("none");
    expect(desktop(CSS.nav, ".mm-nav-cta-short").display).toBe("none");
  });
});

describe("printing chip and sheet (T9, AC-8)", () => {
  test("below 768 px the options are a fixed bottom sheet, 70vh at most, scrolling", () => {
    const sheet = mobile(
      CSS.selection,
      ".mm-selector--printing .mm-selector-options",
    );
    expect(sheet).toMatchObject({
      position: "fixed",
      left: "0",
      right: "0",
      bottom: "0",
      "max-height": "70vh",
      "overflow-y": "auto",
    });
  });

  test("the chip label shows below 768 px and the full label at 768 px and up", () => {
    expect(mobile(CSS.selection, ".mm-selector-value--full").display).toBe(
      "none",
    );
    expect(mobile(CSS.selection, ".mm-selector-value--chip").display).toBe(
      "inline",
    );
    expect(desktop(CSS.selection, ".mm-selector-value--chip").display).toBe(
      "none",
    );
    expect(
      desktop(CSS.selection, ".mm-selector-value--full").display,
    ).toBeUndefined();
  });
});

describe("finish toggles (T10, AC-9)", () => {
  test("below 768 px the toggles show and the Listbox button hides; at 768 px and up the reverse", () => {
    expect(mobile(CSS.selection, ".mm-finish-toggles").display).toBe("flex");
    expect(
      mobile(CSS.selection, ".mm-selector--finish .mm-selector-button").display,
    ).toBe("none");
    expect(desktop(CSS.selection, ".mm-finish-toggles").display).toBe("none");
  });
});

describe("price dock (T11, AC-10)", () => {
  test("below 768 px it sticks to the bottom with the home indicator's inset", () => {
    const dock = mobile(CSS.dock, ".mm-price-dock");
    expect(dock.position).toBe("sticky");
    expect(dock.bottom).toBe("0");
    expect(dock.display).toBe("grid");
    expect(dock.padding).toMatch(/max\(12px, env\(safe-area-inset-bottom\)\)/);
  });

  test("short landscape phones put it in flow (Deviation 5)", () => {
    expect(
      declared(CSS.dock, ".mm-price-dock", [SHORT_LANDSCAPE]).position,
    ).toBe("static");
  });

  test("hidden at 768 px and up", () => {
    expect(desktop(CSS.dock, ".mm-price-dock").display).toBe("none");
  });

  test("the result shell clips without becoming a scroll container, so the dock sticks to the viewport", () => {
    expect(mobile(CSS.result, ".mm-app")["overflow-x"]).toBe("clip");
    expect(mobile(CSS.evaluate, ".mm-app")["overflow-x"]).toBe("clip");
  });

  test("the skeleton's dock slot takes the dock's height and place", () => {
    const slot = mobile(
      CSS.result,
      ".mm-skeleton[data-dock] .mm-skeleton-dock",
    );
    expect(slot.position).toBe("sticky");
    expect(slot.bottom).toBe("0");
    // 1 px border, 10 px padding, 12 px label, 6 px gap, 48 px input.
    expect(slot.height).toBe(
      "calc(77px + max(12px, env(safe-area-inset-bottom)))",
    );
    expect(desktop(CSS.result, ".mm-skeleton-dock").display).toBe("none");
  });
});

describe("non-ok states keep the form (T12, AC-11)", () => {
  test("below 768 px the form hides only beside an ok panel or a data-dock skeleton", () => {
    const hiding = extractRules(CSS.result).filter(
      (r) =>
        r.declarations.some(
          (d) => d.property === "display" && d.value === "none",
        ) && /mm-form-panel/.test(r.selector),
    );
    expect(hiding).toHaveLength(1);
    expect(hiding[0]!.atRules).toEqual([MOBILE]);
    expect(
      hiding[0]!.selector.split(",").map((s) => s.trim().replace(/\s+/g, " ")),
    ).toEqual([
      '.mm-result-page:has(.mm-result[data-status="ok"]) .mm-form-panel',
      ".mm-result-page:has(.mm-skeleton[data-dock]) .mm-form-panel",
    ]);
    // No other stylesheet hides the form.
    for (const [key, file] of Object.entries(FILES)) {
      if (key === "result") continue;
      const others = extractRules(CSS[key as keyof typeof FILES]).filter(
        (r) =>
          /mm-form-panel/.test(r.selector) &&
          r.declarations.some(
            (d) => d.property === "display" && d.value === "none",
          ),
      );
      expect(others, file).toEqual([]);
    }
  });
});

describe("signals as a list (T13, AC-12)", () => {
  test("below 768 px the tiles are rows: one column, no gap, a two-column grid per row with a hairline", () => {
    const tiles = mobile(CSS.result, ".mm-rec-tiles");
    expect(tiles["grid-template-columns"]).toBe("minmax(0, 1fr)");
    expect(tiles.gap).toBe("0");
    const tile = mobile(CSS.result, ".mm-rec-tile");
    expect(tile.display).toBe("grid");
    expect(tile["grid-template-columns"]).toBe("minmax(0, 1fr) auto");
    expect(tile["border-bottom"]).toBe("1px solid var(--glass-stroke)");
    expect(mobile(CSS.result, ".mm-rec-tile:last-child")["border-bottom"]).toBe(
      "0",
    );
    expect(mobile(CSS.result, ".mm-rec-tile-value")["grid-column"]).toBe("2");
    expect(mobile(CSS.result, ".mm-rec-tile-label")["grid-column"]).toBe("1");
  });
});

describe("tooltip never over an open list (T16, AC-15)", () => {
  test("outside any media query, a row holding an open list stacks above the chip row's 3", () => {
    const open = desktop(CSS.result, ".mm-selector-row:has([data-open])");
    const chips = desktop(CSS.chips, ".mm-category-chips");
    expect(Number(chips["z-index"])).toBe(3);
    expect(Number(open["z-index"])).toBeGreaterThan(Number(chips["z-index"]));
  });

  test("the dock sits between the closed row (2) and an open one (4), so the sheet covers it", () => {
    expect(Number(mobile(CSS.dock, ".mm-price-dock")["z-index"])).toBe(3);
    expect(Number(desktop(CSS.result, ".mm-selector-row")["z-index"])).toBe(2);
  });
});

describe("Set picker on phones (T17, AC-16)", () => {
  test("no rule anywhere sets .landing-form-set to display: none", () => {
    for (const [key, file] of Object.entries(FILES)) {
      const hides = extractRules(CSS[key as keyof typeof FILES]).filter(
        (r) =>
          r.selector.split(",").some((s) => s.trim() === ".landing-form-set") &&
          r.declarations.some(
            (d) => d.property === "display" && d.value === "none",
          ),
      );
      expect(hides, file).toEqual([]);
    }
  });

  test("below 768 px the price takes a full row, then the landing Set picker shares one with Evaluate, its label in flow and its button 48 px (S2.12 T12)", () => {
    expect(landing(".landing-form-price").flex).toBe("1 1 100%");
    expect(landing(".landing-form-set").flex).toBe("1 1 0");
    expect(landing(".landing-form-set-label").position).toBe("static");
    expect(
      landing(".landing-form-set .mm-selector-button.mm-set-button").height,
    ).toBe("48px");
    expect(landing(".landing-form-submit").height).toBe("48px");
  });
});

// The PR #29 adversarial review (plan, Critique): each finding's CSS half.
describe("critique fixes (PR #29 review)", () => {
  test("RL-2: the heading's chip row spans the heading, so a lone chip's bubble is not one word wide", () => {
    expect(
      mobile(CSS.result, ".mm-card-heading > .mm-category-chips")["align-self"],
    ).toBe("stretch");
  });

  test("RL-3, A11Y-1: the printing sheet's scrim is a real element that takes taps, not a box-shadow", () => {
    expect(
      mobile(CSS.selection, ".mm-selector--printing .mm-selector-options")[
        "box-shadow"
      ],
    ).toBeUndefined();
    expect(desktop(CSS.selection, ".mm-selector-scrim").display).toBe("none");
    const scrim = mobile(CSS.selection, ".mm-selector-scrim");
    expect(scrim).toMatchObject({
      display: "block",
      position: "fixed",
      inset: "0",
      background: "var(--panel-base)",
    });
    expect(scrim["pointer-events"]).toBeUndefined();
  });

  test("RL-4: a long one-word card name wraps instead of spilling past both edges", () => {
    expect(mobile(CSS.result, ".mm-card-name")["overflow-wrap"]).toBe(
      "anywhere",
    );
  });

  test("RL-5: the chip's pill keeps 12 px of inner padding inside its 8 px inset outline", () => {
    const chip = mobile(CSS.chips, ".mm-category-chip");
    expect(chip["outline-offset"]).toBe("-9px");
    expect(chip["padding-inline"]).toBe("20px");
    expect(mobile(CSS.chips, ".mm-category-chips")["column-gap"]).toBe("0");
  });

  test("A11Y-2: focus scrolling keeps the panel's focusables clear of the dock, but not in short landscape", () => {
    const target =
      '.mm-result[data-status="ok"] .mm-result-grid :is(a, button, input, [tabindex])';
    const margin = (atRules: string[]) =>
      extractRules(CSS.result)
        .filter(
          (r) =>
            r.atRules.join("|") === atRules.join("|") &&
            r.selector.replace(/\s+/g, " ").trim() === target,
        )
        .flatMap((r) => r.declarations)
        .find((d) => d.property === "scroll-margin-bottom")?.value;
    expect(margin([MOBILE])).toBe(
      "calc(85px + max(12px, env(safe-area-inset-bottom)))",
    );
    expect(margin([SHORT_LANDSCAPE])).toBe("0");
  });

  test("S25-SPEC-1: suggestion rows and Set options are 44 px targets below 768 px", () => {
    for (const [css, selector] of [
      [CSS.combobox, ".mm-combobox-option"],
      [CSS.set, ".mm-set-options .mm-selector-option"],
    ] as const) {
      const rule = mobile(css, selector);
      expect(rule["min-height"], selector).toBe("44px");
      expect(rule.display, selector).toBe("flex");
      expect(rule["align-items"], selector).toBe("center");
    }
  });
});
