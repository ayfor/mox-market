// S2.16 T1 (AC-4, AC-6; S2.16d1, S2.16d5): the open nav paints and
// hit-tests above the page. `.mm-app > *` makes the bar and the stage
// z-index 1 siblings, so the later stage covered the open currency list.
// While a Headless UI control in the bar is open, the bar stacks above the
// stage; closed, nothing in nav-bar.css changes its stacking. jsdom does no
// layout, so the behaviour is proven in headless Chrome (plan, T3 to T10);
// this test pins the rule and its relation to the stage's z-index.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { extractRules } from "../../tests/helpers/site-footer-css";

const read = (file: string) =>
  readFileSync(path.join(__dirname, "..", "..", file), "utf8");
const NAV = read("src/components/nav-bar.css");
const SELECT = read("src/components/currency-select.css");
const SHELLS = ["src/app/evaluate/evaluate.css", "src/app/[card]/result.css"];
const MOBILE = "@media (max-width: 767px)";
const OPEN_NAV = ".mm-nav:has([data-open])";
const STAGE_SELECTORS = [".mm-app > *", ".mm-app > .mm-stage"];

const selectorsOf = (selector: string) =>
  selector.split(",").map((s) => s.trim());

function zIndexOf(css: string, selector: string, atRules: string[] = []) {
  const values = extractRules(css)
    .filter(
      (r) =>
        r.atRules.join("|") === atRules.join("|") &&
        selectorsOf(r.selector).includes(selector),
    )
    .flatMap((r) => r.declarations)
    .filter((d) => d.property === "z-index")
    .map((d) => d.value);
  return values.at(-1);
}

describe("the open nav stacks above the page (S2.16 T1)", () => {
  test("nav-bar.css lifts the bar with an integer z-index while a control in it is open", () => {
    const z = zIndexOf(NAV, OPEN_NAV);
    expect(z, `${OPEN_NAV} outside any @media`).toMatch(/^\d+$/);
  });

  test("that z-index is above every z-index the shells give the stage from 768 px up", () => {
    const open = Number(zIndexOf(NAV, OPEN_NAV));
    const stage: string[] = [];
    for (const file of SHELLS) {
      for (const rule of extractRules(read(file))) {
        // The Listbox shows only from 768 px; below that the bar has no
        // list and the stage's phone z-index (S2.5d18) does not apply.
        if (rule.atRules.includes(MOBILE)) continue;
        if (
          !selectorsOf(rule.selector).some((s) => STAGE_SELECTORS.includes(s))
        )
          continue;
        for (const d of rule.declarations) {
          if (d.property === "z-index") stage.push(`${file} ${d.value}`);
        }
      }
    }
    expect(stage.length).toBeGreaterThanOrEqual(SHELLS.length);
    for (const entry of stage) {
      expect(open, entry).toBeGreaterThan(Number(entry.split(" ").at(-1)));
    }
  });

  test("no other nav-bar.css rule sets a z-index, so the closed bar stacks as before", () => {
    const withZ = extractRules(NAV)
      .filter((r) => r.declarations.some((d) => d.property === "z-index"))
      .map((r) => [...r.atRules, r.selector].join(" "));
    // The portalled menu sheet (S2.5 AC-7) is the one other z-index.
    expect(withZ.sort()).toEqual([".mm-nav-sheet-root", OPEN_NAV].sort());
  });

  test("the currency list still renders in place inside the bar (not portalled)", () => {
    const options = extractRules(SELECT)
      .filter(
        (r) =>
          r.atRules.length === 0 &&
          selectorsOf(r.selector).includes(".mm-currency-options"),
      )
      .flatMap((r) => r.declarations)
      .reduce<Record<string, string>>(
        (all, d) => ({ ...all, [d.property]: d.value }),
        {},
      );
    expect(options.position).toBe("absolute");
    expect(options["z-index"]).toBe("20");
  });
});
