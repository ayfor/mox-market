// S2.9 T17 (AC-1; S2.9d14): the selector's and the CAD sign's CSS. The CAD
// sign sets its own advance; the selector uses tokens only; under exactly
// MOBILE the desktop Listbox hides and the sheet group shows with 48 px
// toggles; no rule changes the bar's grid columns or its 56 px height.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  extractRules,
  LITERAL_COLOUR,
} from "../../tests/helpers/site-footer-css";

const read = (name: string) => readFileSync(path.join(__dirname, name), "utf8");
const SELECT = read("currency-select.css");
const PREFIX = read("currency-prefix.css");
const NAV = read("nav-bar.css");
const MOBILE = "@media (max-width: 767px)";

function declared(css: string, selector: string, atRules: string[] = []) {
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

describe("currency CSS (S2.9 T17)", () => {
  test('[data-currency="cad"] sets its own --currency-advance, wider than "$ "', () => {
    const cad = declared(PREFIX, '.mm-currency-field[data-currency="cad"]');
    const usd = declared(PREFIX, ".mm-currency-field");
    expect(cad["--currency-advance"]).toMatch(/^\d+(\.\d+)?em$/);
    expect(parseFloat(cad["--currency-advance"])).toBeGreaterThan(
      parseFloat(usd["--currency-advance"]),
    );
  });

  test("the selector's rules use tokens only (system colours under forced-colors aside)", () => {
    const rules = extractRules(SELECT).filter(
      (r) => !r.atRules.some((a) => a.includes("forced-colors")),
    );
    expect(rules.length).toBeGreaterThan(10);
    for (const rule of rules) {
      for (const d of rule.declarations) {
        expect(
          d.value.replace(/--[\w-]+/g, "--x"),
          `${rule.selector} ${d.property}`,
        ).not.toMatch(LITERAL_COLOUR);
      }
    }
  });

  test("under exactly MOBILE the Listbox hides, the sheet group shows, every toggle is 48 px", () => {
    expect(declared(SELECT, ".mm-currency-select", [MOBILE]).display).toBe(
      "none",
    );
    expect(declared(SELECT, ".mm-currency-sheet").display).toBe("none");
    expect(declared(SELECT, ".mm-currency-sheet", [MOBILE]).display).toBe(
      "flex",
    );
    expect(
      declared(SELECT, ".mm-currency-toggle", [MOBILE])["min-height"],
    ).toBe("48px");
  });

  test("the desktop button is at least 32 px tall", () => {
    expect(
      parseFloat(declared(SELECT, ".mm-currency-button").height),
    ).toBeGreaterThanOrEqual(32);
  });

  test("no currency rule touches .mm-nav's grid columns or the 56 px bar", () => {
    const navCols = extractRules(NAV)
      .filter((r) => r.selector.split(",").some((s) => s.trim() === ".mm-nav"))
      .flatMap((r) =>
        r.declarations.map(
          (d) => `${r.atRules.join("|")} ${d.property}: ${d.value}`,
        ),
      );
    expect(navCols.some((d) => d.includes("grid-template-columns"))).toBe(true);
    expect(navCols).toContain(`${MOBILE} height: 56px`);
    for (const rule of extractRules(SELECT)) {
      expect(rule.selector).not.toMatch(/\.mm-nav\b(?!-end)/);
    }
    // The right group is end-aligned in the bar and dissolves on phones.
    expect(declared(NAV, ".mm-nav > .mm-nav-end")["justify-self"]).toBe("end");
    expect(declared(NAV, ".mm-nav > .mm-nav-end", [MOBILE]).display).toBe(
      "contents",
    );
  });

  // Critique S29-A11Y-1: from 768 to about 900 px the group drew over the
  // tablist, and the CTA wrapped up to 1100 px. The 1fr column may no longer
  // shrink below the group; 768 to 1199 px hides the visible label (still
  // the accessible name) and 768 to 1023 px shows the CTA's short text. The
  // positions are measured over CDP (plan, Critique): no overlap and a
  // one-line CTA at 768, 800, 820, 880, 900, 1024, 1200, 1280 and 1440.
  test("S29-A11Y-1: the right group never shrinks over the tablist", () => {
    const end = declared(NAV, ".mm-nav > .mm-nav-end");
    expect(end["min-width"]).toBeUndefined();
  });

  test("S29-A11Y-1: 768 to 1199 px hides the label visually, 768 to 1023 px shortens the CTA", () => {
    const MID = "@media (min-width: 768px) and (max-width: 1199px)";
    const NARROW = "@media (min-width: 768px) and (max-width: 1023px)";
    const label = declared(SELECT, ".mm-currency-label", [MID]);
    expect(label).toMatchObject({
      position: "absolute",
      width: "1px",
      height: "1px",
      overflow: "hidden",
    });
    expect(label.display).toBeUndefined();
    expect(
      declared(NAV, ".mm-nav-end:has(.mm-currency-select) .mm-nav-cta-long", [
        NARROW,
      ]).display,
    ).toBe("none");
    expect(
      declared(NAV, ".mm-nav-end:has(.mm-currency-select) .mm-nav-cta-short", [
        NARROW,
      ]).display,
    ).toBe("inline");
  });
});
