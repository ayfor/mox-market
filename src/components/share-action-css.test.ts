// S7.1 T11 (AC-1; S7.1d4, S7.1d10): the actions row and the Share button's
// look, read from their own stylesheet with S2.2's at-rule aware reader.
// Tokens only; a sapphire-tinted secondary action, never solid ruby; a
// wrapping row; 36 px on desktop and 44 px targets with 16 px field text on
// phones; a status line as tall as the button, on its line. The sticky
// price dock and the skeleton are untouched.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { GLASS_BLUR_ORDER_COMMENT } from "../../tests/helpers/glass-blur-comment";
import {
  extractRules,
  LITERAL_COLOUR,
} from "../../tests/helpers/site-footer-css";

const CSS = readFileSync(path.join(__dirname, "share-action.css"), "utf8");
const MOBILE = "@media (max-width: 767px)";
const SAPPHIRE_FILL =
  "color-mix(in srgb, var(--mox-sapphire) 20%, transparent)";
const SAPPHIRE_STROKE =
  "1px solid color-mix(in srgb, var(--mox-sapphire) 50%, transparent)";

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

/**
 * A value with token names dropped, and a tint of a token over transparent
 * (color-mix of a var()) read as a token: the only use of "transparent".
 */
const stripNames = (value: string) =>
  value
    .replace(
      /color-mix\(in srgb, var\(--[\w-]+\) \d+%, transparent\)/g,
      "var(--x)",
    )
    .replace(/--[\w-]+/g, "--x");

describe("share-action.css (S7.1 T11)", () => {
  test("no literal colour anywhere", () => {
    const rules = extractRules(CSS);
    expect(rules.flatMap((r) => r.declarations).length).toBeGreaterThan(20);
    for (const rule of rules) {
      for (const d of rule.declarations) {
        expect(
          stripNames(d.value),
          `${rule.selector} ${d.property}`,
        ).not.toMatch(LITERAL_COLOUR);
      }
    }
    // The tint is over the token, not a literal.
    expect(stripNames(SAPPHIRE_FILL)).toBe("var(--x)");
  });

  test("Share is the sapphire secondary action, never ruby", () => {
    expect(declared(".mm-share-button")).toMatchObject({
      background: SAPPHIRE_FILL,
      border: SAPPHIRE_STROKE,
      color: "var(--fg-primary)",
    });
    expect(CSS).not.toMatch(/--mox-ruby/);
  });

  test("the row is a wrapping flex row with a fixed gap", () => {
    expect(declared(".mm-rec-actions")).toMatchObject({
      display: "flex",
      "flex-wrap": "wrap",
      gap: "8px",
    });
  });

  test("outside @media the button and the status line are 36 px; on phones 44 px, with 16 px field text", () => {
    expect(declared(".mm-share-button")["min-height"]).toBe("36px");
    expect(declared(".mm-rec-action-status")["min-height"]).toBe("36px");
    for (const selector of [
      ".mm-share-button",
      ".mm-rec-action-status",
      ".mm-share-field",
    ]) {
      expect(declared(selector, [MOBILE])["min-height"], selector).toBe("44px");
    }
    expect(declared(".mm-share-field", [MOBILE])["font-size"]).toBe("16px");
  });

  test("each action's status follows every button and its field wraps under them, so a second action never moves (critique S71-LAYOUT-2)", () => {
    // The action's wrapper adds no box: its button, status and field are
    // items of the row itself, ordered buttons, then statuses, then fields.
    expect(declared(".mm-rec-action")).toMatchObject({
      display: "contents",
    });
    expect(declared(".mm-rec-action-status")).toMatchObject({
      order: "1",
      margin: "0",
      "min-height": "36px",
    });
    expect(declared(".mm-rec-action-panel")).toMatchObject({
      order: "2",
      "flex-basis": "100%",
    });
    expect(declared(".mm-rec-actions")["align-items"]).toBe("center");
    expect(declared(".mm-rec-action-status")).toMatchObject({
      color: "var(--fg-secondary)",
    });
  });

  test("the button and the field have the sapphire focus outline", () => {
    for (const selector of [
      ".mm-share-button:focus-visible",
      ".mm-share-field:focus-visible",
    ]) {
      expect(declared(selector), selector).toMatchObject({
        outline: "2px solid var(--mox-sapphire-bright)",
      });
    }
  });

  test("the price dock component and the skeleton are unchanged from origin/main", () => {
    let diff: string;
    try {
      diff = execFileSync(
        "git",
        [
          "diff",
          "--name-only",
          "origin/main",
          "--",
          "src/components/price-dock.tsx",
          "src/app/[card]/panel-skeleton.tsx",
        ],
        { cwd: path.join(__dirname, "..", ".."), encoding: "utf8" },
      );
    } catch {
      // No git or no origin/main (a tarball checkout): nothing to compare.
      return;
    }
    expect(diff.trim()).toBe("");
  });

  // S2.13d5: S2.13 reorders the blur pair in price-dock.css (-webkit- first,
  // so Lightning CSS keeps both forms). That reorder and its comment are the
  // only change this guard allows there; any other changed line fails.
  test("price-dock.css differs from origin/main only by S2.13's reordered blur pair", () => {
    let diff: string;
    try {
      diff = execFileSync(
        "git",
        ["diff", "-U0", "origin/main", "--", "src/components/price-dock.css"],
        { cwd: path.join(__dirname, "..", ".."), encoding: "utf8" },
      );
    } catch {
      return;
    }
    const allowed = new Set([
      "backdrop-filter: blur(var(--glass-blur));",
      "-webkit-backdrop-filter: blur(var(--glass-blur));",
      GLASS_BLUR_ORDER_COMMENT,
    ]);
    const changed = diff
      .split("\n")
      .filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---) /.test(l))
      .map((l) => l.slice(1).trim());
    expect(changed.filter((l) => !allowed.has(l))).toEqual([]);
  });
});
