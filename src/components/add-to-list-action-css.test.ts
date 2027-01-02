// S6.1 T10 (AC-11; S6.1d10): "Add to list" looks like Share, a sapphire
// secondary action, 36 px on desktop and 44 px targets on phones, tokens
// only; it adds no rule that changes S7.1d18's row, and the price dock, the
// skeleton and S7.1's components are untouched.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { GLASS_BLUR_ORDER_COMMENT } from "../../tests/helpers/glass-blur-comment";
import {
  extractRules,
  LITERAL_COLOUR,
} from "../../tests/helpers/site-footer-css";

const CSS = readFileSync(
  path.join(__dirname, "add-to-list-action.css"),
  "utf8",
);
const SHARE_CSS = readFileSync(
  path.join(__dirname, "share-action.css"),
  "utf8",
);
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

const stripNames = (value: string) =>
  value
    .replace(
      /color-mix\(in srgb, var\(--[\w-]+\) \d+%, transparent\)/g,
      "var(--x)",
    )
    .replace(/--[\w-]+/g, "--x");

describe("add-to-list-action.css (T10)", () => {
  test("no literal colour anywhere", () => {
    const rules = extractRules(CSS);
    expect(rules.flatMap((r) => r.declarations).length).toBeGreaterThan(10);
    for (const rule of rules) {
      for (const d of rule.declarations) {
        expect(
          stripNames(d.value),
          `${rule.selector} ${d.property}`,
        ).not.toMatch(LITERAL_COLOUR);
      }
    }
  });

  test("the same fill, stroke and text colour as Share, never ruby", () => {
    const add = declared(CSS, ".mm-list-add-button");
    const share = declared(SHARE_CSS, ".mm-share-button");
    for (const property of [
      "background",
      "border",
      "color",
      "border-radius",
      "font",
      "padding",
    ]) {
      expect(add[property], property).toBe(share[property]);
    }
    expect(CSS).not.toMatch(/--mox-ruby/);
  });

  test("36 px from 768 px, 44 px below", () => {
    expect(declared(CSS, ".mm-list-add-button")["min-height"]).toBe("36px");
    expect(declared(CSS, ".mm-list-add-button", [MOBILE])["min-height"]).toBe(
      "44px",
    );
  });

  test("the status line's View list link is a 44 px target on phones (PR #41 review A11Y-3)", () => {
    const link = declared(CSS, ".mm-list-view-link", [MOBILE]);
    expect(link["min-height"]).toBe("44px");
    expect(link.display).toBe("inline-flex");
    expect(link["align-items"]).toBe("center");
  });

  test("it styles none of S7.1d18's row classes", () => {
    const selectors = extractRules(CSS).flatMap((r) =>
      r.selector.split(",").map((s) => s.trim()),
    );
    for (const selector of selectors) {
      expect(selector).not.toMatch(
        /\.mm-rec-actions|\.mm-rec-action(-status|-panel)?\b|\.mm-share/,
      );
    }
  });

  test("the price dock component, the skeleton and S7.1's components are unchanged from origin/main", () => {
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
          "src/components/result-actions.tsx",
          "src/components/share-action.tsx",
          "src/components/share-action.css",
        ],
        { cwd: path.resolve(__dirname, "..", ".."), encoding: "utf8" },
      );
    } catch {
      // A checkout without origin/main (a shallow CI clone) proves nothing here.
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
        { cwd: path.resolve(__dirname, "..", ".."), encoding: "utf8" },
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
