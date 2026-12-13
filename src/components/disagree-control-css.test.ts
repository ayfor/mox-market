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

  test("below 768 px: 44 px targets, 16 px field text and a 44 px slot", () => {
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
    });
  });

  // PR #34 review (S52-IAC-5): S2.5's result-grid rule clears the dock for
  // every input and button in an ok panel, with the safe-area inset; a local
  // constant would lose to it on specificity and be too small with a notch.
  test("the dock clearance is S2.5's result-grid rule, not a local constant", () => {
    const declaresScrollMargin = extractRules(CSS).some((r) =>
      r.declarations.some((d) => d.property.startsWith("scroll-margin")),
    );
    expect(declaresScrollMargin).toBe(false);
    const result = readFileSync(
      path.join(__dirname, "../app/[card]/result.css"),
      "utf8",
    );
    const grid = extractRules(result).find(
      (r) =>
        r.atRules.join("|") === MOBILE &&
        /\.mm-result\[data-status="ok"\]\s+\.mm-result-grid\s+:is\(a, button, input, \[tabindex\]\)/.test(
          r.selector,
        ),
    );
    expect(
      grid?.declarations.find((d) => d.property === "scroll-margin-bottom")
        ?.value,
    ).toBe("calc(85px + max(12px, env(safe-area-inset-bottom)))");
    const view = readFileSync(
      path.join(__dirname, "../app/[card]/result-view.tsx"),
      "utf8",
    );
    const gridAt = view.indexOf('className="mm-result-grid"');
    const controlAt = view.indexOf("<DisagreeControl");
    expect(gridAt).toBeGreaterThan(-1);
    expect(controlAt).toBeGreaterThan(gridAt);
  });

  // S52-IAC-6: the field's focus indicator is the buttons' sapphire outline
  // (about 4.5:1), not only the ruby border (about 2.1:1 on glass).
  test("the field shows the sapphire focus-visible outline", () => {
    expect(declared(".mm-disagree-input:focus-visible")).toMatchObject({
      outline: "2px solid var(--mox-sapphire-bright)",
      "outline-offset": "2px",
    });
  });

  // S52-IAC-4: the status line is always present in the ready slot; empty,
  // it is visually hidden and out of flow, so the slot's height is unchanged.
  test("an empty status line takes no space", () => {
    expect(declared(".mm-disagree")).toMatchObject({ position: "relative" });
    expect(declared(".mm-disagree-status:empty")).toMatchObject({
      position: "absolute",
      width: "1px",
      height: "1px",
      overflow: "hidden",
      padding: "0",
      border: "0",
    });
  });
});
