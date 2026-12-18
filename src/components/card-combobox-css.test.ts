// UI patch review T6, UI-1, UI-2: the suggestion and Set lists' CSS
// contract. The base list is absolute under its field and above the form;
// the --above variants flip it upward; the landing form keeps the Set
// picker at every width (S2.5 AC-16, which retired the 480 px rule); the
// entry form's row wraps at 960 px and lets the Set field shrink to 140 px.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  extractRules,
  LITERAL_COLOUR,
} from "../../tests/helpers/site-footer-css";

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

/** The declarations of `selector` (exact) under exactly `atRules`, last wins. */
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

describe("card-combobox.css (T6)", () => {
  const CSS = read("src/components/card-combobox.css");

  test("only the option the user moved to is highlighted, never Headless UI's default (PO9B-kBupXLo)", () => {
    expect(declared(CSS, ".mm-combobox-option--active").background).toBe(
      "var(--glass-fill-strong)",
    );
    expect(CSS).not.toMatch(/\.mm-combobox-option\[data-(focus|active)\]/);
  });

  test("the base list sits absolutely under its field, above the form", () => {
    const base = declared(CSS, ".mm-combobox-options");
    expect(base.position).toBe("absolute");
    expect(base.top).toBe("calc(100% + 6px)");
    expect(base.left).toBe("0");
    expect(base.right).toBe("0");
    expect(Number(base["z-index"])).toBeGreaterThanOrEqual(20);
    expect(base["max-height"]).toBe("280px");
    expect(base["overflow-y"]).toBe("auto");
  });

  test("the --above list flips upward and comes after the base rule", () => {
    const above = declared(CSS, ".mm-combobox-options--above");
    expect(above.top).toBe("auto");
    expect(above.bottom).toBe("calc(100% + 6px)");
    const order = extractRules(CSS).map((r) => r.selector);
    expect(order.indexOf(".mm-combobox-options--above")).toBeGreaterThan(
      order.indexOf(".mm-combobox-options"),
    );
  });

  test("card-combobox.tsx loads it, so the landing page has the list's styles", () => {
    expect(read("src/components/card-combobox.tsx")).toMatch(
      /import "\.\/card-combobox\.css";/,
    );
  });
});

describe("set-select.css (T6)", () => {
  const CSS = read("src/components/set-select.css");

  test("the Set button is a 44 px target, outranking the 40 px selector button", () => {
    expect(declared(CSS, ".mm-selector-button.mm-set-button").height).toBe(
      "44px",
    );
  });

  test("the upward Set list flips with two-class specificity", () => {
    const above = declared(CSS, ".mm-selector-options.mm-set-options--above");
    expect(above.top).toBe("auto");
    expect(above.bottom).toBe("calc(100% + 4px)");
  });
});

describe("the landing form on narrow screens (UI-1; S2.5 AC-1, AC-16)", () => {
  const CSS = read("src/app/landing.css");
  // S2.5: the 768 and 480 px rules gave way to the one mobile breakpoint.
  // The landing stacks through 768 px (S2.5 critique RL-1).
  const MOBILE = ["@media (max-width: 768px)"];

  test("below 768 px the row wraps: the card and the price each take a full line, then Set shares a row with Evaluate (S2.12 T12)", () => {
    expect(declared(CSS, ".landing-form", MOBILE)["flex-wrap"]).toBe("wrap");
    expect(declared(CSS, ".landing-form-card", MOBILE).flex).toBe("1 1 100%");
    expect(declared(CSS, ".landing-form-price", MOBILE).flex).toBe("1 1 100%");
    expect(declared(CSS, ".landing-form-set", MOBILE).flex).toBe("1 1 0");
    expect(declared(CSS, ".landing-form-submit", MOBILE).flex).toBe(
      "0 0 120px",
    );
    expect(declared(CSS, ".landing-form", MOBILE)["align-items"]).toBe(
      "flex-end",
    );
  });

  test("the Set picker is never hidden: no rule sets .landing-form-set to display: none (T17, AC-16)", () => {
    const hides = extractRules(CSS).filter(
      (r) =>
        r.selector.split(",").some((s) => s.trim() === ".landing-form-set") &&
        r.declarations.some(
          (d) => d.property === "display" && d.value === "none",
        ),
    );
    expect(hides).toEqual([]);
    expect(CSS).not.toMatch(/max-width:\s*480px/);
  });

  test("the landing form opens both lists upward", () => {
    const source = read("src/app/landing-form.tsx");
    expect(source).toMatch(
      /optionsClassName="mm-combobox-options mm-combobox-options--above"/,
    );
    expect(source).toMatch(
      /optionsClassName="mm-selector-options mm-set-options mm-set-options--above"/,
    );
  });
});

describe("the entry form row (UI-2)", () => {
  const CSS = read("src/components/entry-form.css");

  test("the Set field shrinks from 200 px to 140 px before the card field gives way", () => {
    const set = declared(CSS, ".mm-field--set");
    expect(set.flex).toBe("0 1 200px");
    expect(set["min-width"]).toBe("140px");
    expect(set.width).toBeUndefined();
  });

  test("the row wraps at 960 px: the card on a full line, then price, Set and Evaluate share one (S2.12 T12)", () => {
    const WRAP = ["@media (max-width: 960px)"];
    expect(declared(CSS, ".mm-form-row", WRAP)["flex-wrap"]).toBe("wrap");
    expect(declared(CSS, ".mm-field--grow", WRAP).flex).toBe("1 1 100%");
    expect(declared(CSS, ".mm-field--price", WRAP).flex).toBe("1 1 auto");
    const set = declared(CSS, ".mm-field--set", WRAP);
    expect(set.flex).toBe("0 1 200px");
    expect(set["min-width"]).toBe("140px");
  });
});

// --- S2.7 T11 (AC-1, AC-7; S2.7d7): the field wrapper and its indicator -----
describe("the field wrapper (S2.7 T11)", () => {
  const CSS = read("src/components/card-combobox.css");
  const MOBILE = ["@media (max-width: 767px)"];

  test(".mm-combobox-field is a relative block", () => {
    const field = declared(CSS, ".mm-combobox-field");
    expect(field.position).toBe("relative");
    expect(field.display).toBe("block");
  });

  test("its indicator's slot is absolute, centred without a transform, 12 px from the end (S2.12d1)", () => {
    const slot = declared(CSS, ".mm-combobox-indicator-slot");
    expect(slot.position).toBe("absolute");
    expect(slot["inset-block"]).toBe("0");
    expect(slot["margin-block"]).toBe("auto");
    expect(slot["inset-inline-end"]).toBe("12px");
    expect(slot.transform).toBeUndefined();
  });

  test("the slot clips at the indicator's size, and the field itself never clips, so its focus ring shows (S2.12 T9)", () => {
    const slot = declared(CSS, ".mm-combobox-indicator-slot");
    expect(slot.overflow).toBe("clip");
    expect(slot.width).toBe("var(--loading-indicator-size)");
    expect(slot.height).toBe("var(--loading-indicator-size)");
    expect(slot["pointer-events"]).toBe("none");
    const field = declared(CSS, ".mm-combobox-field");
    for (const property of [
      "contain",
      "overflow",
      "overflow-x",
      "overflow-y",
      "overflow-clip-margin",
    ]) {
      expect(field[property], property).toBeUndefined();
    }
    // The indicator is no longer a direct child of the field.
    expect(
      extractRules(CSS).filter((r) =>
        /\.mm-combobox-field\s*>\s*\.mm-loading-indicator/.test(r.selector),
      ),
    ).toEqual([]);
  });

  test.each([
    ".mm-combobox-field > .mm-input",
    ".mm-combobox-field > .landing-form-input",
  ])("%s reserves the indicator's room at its end", (selector) => {
    expect(declared(CSS, selector)["padding-inline-end"]).toBe(
      "calc(var(--loading-indicator-size) + 20px)",
    );
  });

  test("the arc: the light placeholder on the white fields, the secondary on MOBILE's glass .mm-input", () => {
    expect(
      declared(CSS, ".mm-combobox-indicator-slot > .mm-loading-indicator")[
        "border-top-color"
      ],
    ).toBe("var(--fg-placeholder-on-light)");
    expect(
      declared(
        CSS,
        ".mm-combobox-field > .mm-input ~ .mm-combobox-indicator-slot > .mm-loading-indicator",
        MOBILE,
      )["border-top-color"],
    ).toBe("var(--fg-secondary)");
    // The landing field stays white at every width: no MOBILE override for it.
    expect(
      extractRules(CSS).filter((r) =>
        /landing-form-input\s*~\s*\.mm-loading-indicator/.test(r.selector),
      ),
    ).toEqual([]);
  });
});

// --- S2.12 T12 (AC-4, AC-5, AC-8; S2.12d9, S2.12d10): the needs-card look and
// the tooltip, shown by CSS only, so server HTML and hydration agree.
describe("the Set picker's needs-card tooltip (S2.12 T12)", () => {
  const CSS = read("src/components/set-select.css");
  const LANDING = read("src/app/landing.css");
  const LANDING_MOBILE = ["@media (max-width: 768px)"];

  test("it is absolute and hidden by visibility and opacity at rest", () => {
    const tip = declared(CSS, ".mm-set-tooltip");
    expect(tip.position).toBe("absolute");
    expect(tip.bottom).toBe("100%");
    expect(tip.visibility).toBe("hidden");
    expect(tip.opacity).toBe("0");
    expect(tip["max-width"]).toBe("min(240px, calc(100vw - 32px))");
    expect(tip["margin-bottom"]).toBe("var(--set-tooltip-gap)");
  });

  test("only hover and focus-within on a needs-card wrapper show it, and a dismissed one hides it", () => {
    const shows = extractRules(CSS).filter(
      (r) =>
        r.declarations.some(
          (d) => d.property === "visibility" && d.value === "visible",
        ) && r.selector.includes("mm-set-tooltip"),
    );
    expect(shows.map((r) => r.selector)).toEqual([
      "[data-needs-card]:hover > .mm-set-tooltip, [data-needs-card]:focus-within > .mm-set-tooltip",
    ]);
    expect(shows[0].atRules).toEqual([]);
    expect(
      declared(CSS, "[data-needs-card]:hover > .mm-set-tooltip").opacity,
    ).toBe("1");
    const dismissed = declared(
      CSS,
      "[data-needs-card][data-tooltip-dismissed] > .mm-set-tooltip",
    );
    expect(dismissed.visibility).toBe("hidden");
    expect(dismissed.opacity).toBe("0");
  });

  test("a bridge fills the gap to the picker, so hover holds across it (WCAG 1.4.13)", () => {
    const bridge = declared(CSS, ".mm-set-tooltip::after");
    expect(bridge.top).toBe("100%");
    expect(bridge.height).toBe("var(--set-tooltip-gap)");
    expect(declared(CSS, "[data-needs-card]")["--set-tooltip-gap"]).toBe("6px");
    // The landing's label sits above its wrapper on desktop, not on phones.
    expect(
      declared(LANDING, ".landing-form-set[data-needs-card]")[
        "--set-tooltip-gap"
      ],
    ).toBe("24px");
    expect(
      declared(LANDING, ".landing-form-set[data-needs-card]", LANDING_MOBILE)[
        "--set-tooltip-gap"
      ],
    ).toBe("6px");
  });

  // Critique A11Y-1: on touch the tooltip, shown by the tap's sticky hover,
  // sits over the price row at phone widths; it must never swallow a tap.
  test("on touch (hover: none) the tooltip lets taps through to the field it covers (critique A11Y-1)", () => {
    expect(
      declared(CSS, ".mm-set-tooltip", ["@media (hover: none)"])[
        "pointer-events"
      ],
    ).toBe("none");
    expect(declared(CSS, ".mm-set-tooltip")["pointer-events"]).toBeUndefined();
  });

  // Critique S212-FLICKER-1: the Set lookup's indicator (S2.7d8) spins inside
  // the button; the button clips its own content so that animated layer has a
  // clipping ancestor (as S2.12d1's slot gives the card field's) and the gem
  // is never re-layered. Its own outline is not clipped by its overflow.
  test("the Set button clips its content, so its loading indicator's layer is bounded, without contain (critique S212-FLICKER-1)", () => {
    const button = declared(CSS, ".mm-selector-button.mm-set-button");
    expect(button.overflow).toBe("clip");
    expect(button.contain).toBeUndefined();
    expect(button["overflow-clip-margin"]).toBeUndefined();
  });

  test("the needs-card button looks disabled as [data-disabled] does: opacity 0.5, not-allowed", () => {
    const look = declared(
      CSS,
      "[data-needs-card] .mm-selector-button.mm-set-button",
    );
    expect(look.opacity).toBe("0.5");
    expect(look.cursor).toBe("not-allowed");
  });

  test("tokens only: no literal colour in the tooltip or needs-card rules", () => {
    const rules = extractRules(CSS).filter(
      (r) =>
        r.selector.includes("mm-set-tooltip") ||
        r.selector.includes("data-needs-card"),
    );
    expect(rules.length).toBeGreaterThanOrEqual(5);
    for (const rule of rules)
      for (const d of rule.declarations)
        expect(
          d.value.replace(/var\(\s*--[\w-]+/g, "var("),
          `${rule.selector} ${d.property}`,
        ).not.toMatch(LITERAL_COLOUR);
  });
});
