// S6.1 /list phone targets (S2.5's 44 px rule; PR #41 review A11Y-5): the
// row's name link and a stale row's "Check again" link are 44 px tall on
// phones, like the remove and Undo buttons beside them.
// S6.2 T15 (S6.2d9, S6.2d10): the summary panel uses tokens only, the rows'
// glass, nothing fixed or sticky, wrapping lines; the page reserves height.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { extractRules } from "../../../tests/helpers/site-footer-css";

const CSS = readFileSync(path.join(__dirname, "list.css"), "utf8");
const MOBILE = "@media (max-width: 767px)";

function phone(selector: string) {
  return extractRules(CSS)
    .filter(
      (r) =>
        r.atRules.join("|") === MOBILE &&
        r.selector.split(",").some((s) => s.trim() === selector),
    )
    .flatMap((r) => r.declarations)
    .reduce<Record<string, string>>(
      (all, d) => ({ ...all, [d.property]: d.value }),
      {},
    );
}

describe("list.css phone targets", () => {
  test.each([
    ".mm-list-remove",
    ".mm-list-undo",
    ".mm-list-name",
    ".mm-list-check-again",
  ])("%s is at least 44 px tall below 768 px", (selector) => {
    expect(phone(selector)["min-height"]).toBe("44px");
  });

  test.each([".mm-list-name", ".mm-list-check-again"])(
    "%s centres its text in the taller box",
    (selector) => {
      expect(phone(selector).display).toBe("inline-flex");
      expect(phone(selector)["align-items"]).toBe("center");
    },
  );
});

/** Every declaration of `selector` outside any at-rule. */
function base(selector: string) {
  return extractRules(CSS)
    .filter(
      (r) =>
        r.atRules.length === 0 &&
        r.selector.split(",").some((s) => s.trim() === selector),
    )
    .flatMap((r) => r.declarations)
    .reduce<Record<string, string>>(
      (all, d) => ({ ...all, [d.property]: d.value }),
      {},
    );
}

describe("list.css summary panel (S6.2 T15)", () => {
  const SUMMARY = [
    ".mm-list-summary",
    ".mm-list-summary-heading",
    ".mm-list-summary-line",
  ];

  test.each(SUMMARY)("%s uses tokens only: no literal colour", (selector) => {
    const declarations = base(selector);
    expect(Object.keys(declarations).length).toBeGreaterThan(0);
    for (const [property, value] of Object.entries(declarations)) {
      expect(value, property).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
      if (/colou?r|background|border/.test(property)) {
        expect(value, property).toMatch(/var\(--/);
      }
    }
  });

  test("the panel is glass like the rows, and neither fixed nor sticky", () => {
    const panel = base(".mm-list-summary");
    const row = base(".mm-list-row");
    expect(panel.background).toBe(row.background);
    expect(panel.border).toBe(row.border);
    expect(panel["border-radius"]).toBe(row["border-radius"]);
    expect(CSS).not.toMatch(/position:\s*(fixed|sticky)/);
  });

  test("a summary line wraps anywhere, so a LARGE total cannot widen the page", () => {
    expect(base(".mm-list-summary-line")["overflow-wrap"]).toBe("anywhere");
    expect(base(".mm-list-summary-line")["font-variant-numeric"]).toBe(
      "tabular-nums",
    );
  });

  test("the page reserves the viewport under the top bar (S6.2d10)", () => {
    expect(base(".mm-list-page")["min-height"]).toBe("calc(100dvh - 72px)");
    expect(phone(".mm-list-page")["min-height"]).toBe("calc(100dvh - 56px)");
  });
});
