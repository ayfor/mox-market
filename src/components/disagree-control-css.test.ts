// S5.2 T15 (AC-6, layout; S5.2d11, S5.2d13): the Disagree control's look,
// read from its own stylesheet with S2.2's at-rule aware reader. Tokens only;
// a quiet text trigger, a glass field, a solid ruby submit (action) and an
// Amethyst-tinted glass status line (state); a reserved line while the log
// is in flight; 44 px targets, 16 px field text and a dock-clearing scroll
// margin on phones.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  extractRules,
  LITERAL_COLOUR,
} from "../../tests/helpers/site-footer-css";

const CSS = readFileSync(path.join(__dirname, "disagree-control.css"), "utf8");
const MOBILE = "@media (max-width: 767px)";

/** The declarations of `selector` under exactly `atRules`, last wins. */
function declared(selector: string, atRules: string[] = []) {
  return extractRules(CSS)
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

/** Drops var() token names, so var(--mox-white) is not read as "white". */
const stripNames = (value: string) => value.replace(/--[\w-]+/g, "--x");

describe("disagree-control.css (T15)", () => {
  test("no literal colour anywhere", () => {
    const values = extractRules(CSS).flatMap((r) =>
      r.declarations.map((d) => `${r.selector} { ${d.property}: ${d.value} }`),
    );
    expect(values.length).toBeGreaterThan(20);
    for (const rule of extractRules(CSS)) {
      for (const d of rule.declarations) {
        expect(
          stripNames(d.value),
          `${rule.selector} ${d.property}`,
        ).not.toMatch(LITERAL_COLOUR);
      }
    }
  });

  test("the trigger is a quiet text button", () => {
    expect(declared(".mm-disagree-trigger")).toMatchObject({
      background: "none",
      color: "var(--fg-secondary)",
      font: "var(--ts-body-sm)",
    });
  });

  test("the submit is solid ruby (action); the field is the glass surface", () => {
    expect(declared(".mm-disagree-submit")).toMatchObject({
      background: "var(--mox-ruby)",
      color: "var(--fg-on-ruby)",
    });
    expect(declared(".mm-disagree-input")).toMatchObject({
      background: "var(--glass-surface)",
    });
  });

  test("the status line is Amethyst-tinted glass (state)", () => {
    expect(declared(".mm-disagree-status")).toMatchObject({
      background:
        "linear-gradient(var(--bg-amethyst-15), var(--bg-amethyst-15)), var(--panel-base)",
      border: "1px solid var(--glass-stroke)",
    });
  });

  test("outside any @media the pending slot reserves 24 px", () => {
    expect(
      declared('[data-disagree-slot][data-state="pending"]'),
    ).toMatchObject({ "min-height": "24px" });
  });

  test("below 768 px: 44 px targets, 16 px field text, a 44 px slot and a dock-clearing scroll margin", () => {
    for (const selector of [
      ".mm-disagree-trigger",
      ".mm-disagree-input",
      ".mm-disagree-submit",
      '[data-disagree-slot][data-state="pending"]',
    ]) {
      expect(declared(selector, [MOBILE]), selector).toMatchObject({
        "min-height": "44px",
      });
    }
    expect(declared(".mm-disagree-input", [MOBILE])).toMatchObject({
      "font-size": "16px",
      "scroll-margin-bottom": "96px",
    });
  });
});
