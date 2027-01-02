// S2.13 T15 (Deviation 9, ruling R-A; S2.13d9): an open list in the form
// panel paints above the result page. With the blur computed in Chromium,
// `.mm-form-panel` is a stacking context, so the Set list and the card
// suggestion list that hang out of it are confined to it and the later
// siblings (the stale banner, the category chips, the selector row) paint
// over them. While a Headless UI control in the panel is open, the panel
// stacks above those siblings; closed, nothing in entry-form.css changes its
// stacking. jsdom does no layout, so the behaviour is proven in headless
// Chrome (plan, T16); this test pins the rule and its relation to the
// siblings' z-index, as nav-layering-css.test.ts does for the nav (S2.16d5).
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { extractRules } from "../../tests/helpers/site-footer-css";

const read = (file: string) =>
  readFileSync(path.join(__dirname, "..", "..", file), "utf8");
const FORM = read("src/components/entry-form.css");
const OPEN_PANEL = ".mm-form-panel:has([data-open])";
/** The panel's later siblings on the result page that set a z-index. */
const SIBLINGS: { file: string; selector: string }[] = [
  { file: "src/components/category-chips.css", selector: ".mm-category-chips" },
  { file: "src/app/[card]/result.css", selector: ".mm-selector-row" },
  {
    file: "src/app/[card]/result.css",
    selector: ".mm-selector-row:has([data-open])",
  },
];

const selectorsOf = (selector: string) =>
  selector.split(",").map((s) => s.trim());

function declarationsOf(css: string, selector: string) {
  return extractRules(css)
    .filter(
      (r) =>
        r.atRules.length === 0 && selectorsOf(r.selector).includes(selector),
    )
    .flatMap((r) => r.declarations);
}

const zIndexOf = (css: string, selector: string) =>
  declarationsOf(css, selector)
    .filter((d) => d.property === "z-index")
    .map((d) => d.value)
    .at(-1);

describe("an open list in the form panel stacks above the result page (S2.13 T15)", () => {
  test("entry-form.css lifts the panel with an integer z-index while a control in it is open", () => {
    const z = zIndexOf(FORM, OPEN_PANEL);
    expect(z, `${OPEN_PANEL} outside any @media`).toMatch(/^\d+$/);
  });

  test("the panel is positioned, so that z-index applies", () => {
    const position = declarationsOf(FORM, ".mm-form-panel")
      .filter((d) => d.property === "position")
      .map((d) => d.value)
      .at(-1);
    expect(position).toBe("relative");
  });

  test("that z-index is above every z-index of the panel's later siblings", () => {
    const open = Number(zIndexOf(FORM, OPEN_PANEL));
    for (const { file, selector } of SIBLINGS) {
      const z = zIndexOf(read(file), selector);
      expect(z, `${file} ${selector}`).toMatch(/^\d+$/);
      expect(open, `${file} ${selector} is ${z}`).toBeGreaterThan(Number(z));
    }
  });

  test("no other entry-form.css rule sets a z-index, so the closed panel stacks as before", () => {
    const withZ = extractRules(FORM)
      .filter((r) => r.declarations.some((d) => d.property === "z-index"))
      .map((r) => [...r.atRules, r.selector].join(" "));
    expect(withZ).toEqual([OPEN_PANEL]);
  });
});
