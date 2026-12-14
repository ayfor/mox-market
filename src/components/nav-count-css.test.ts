// S6.1 T13 (AC-2; S6.1d11): the List tab's count is a fixed 3ch box with
// tabular numerals, so a count appearing after hydration changes no box;
// S2.5's bar and sheet rules are unchanged.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { extractRules } from "../../tests/helpers/site-footer-css";

const CSS = readFileSync(path.join(__dirname, "nav-bar.css"), "utf8");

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

describe("the count slot (T13)", () => {
  test("a fixed 3ch box, tabular numerals, centred", () => {
    expect(declared(".mm-nav-count")).toMatchObject({
      display: "inline-block",
      "inline-size": "3ch",
      "font-variant-numeric": "tabular-nums",
      "text-align": "center",
    });
  });

  test("only outside a media query, and nothing else styles it", () => {
    const rules = extractRules(CSS).filter((r) =>
      r.selector.includes("mm-nav-count"),
    );
    expect(rules).toHaveLength(1);
    expect(rules[0].atRules).toEqual([]);
  });

  test("S2.5's 56 px bar and 48 px sheet items hold", () => {
    expect(declared(".mm-nav-sheet-link")["min-height"]).toBe("48px");
    const mobileNav = declared(".mm-nav", ["@media (max-width: 767px)"]);
    expect(JSON.stringify(mobileNav)).toContain("56px");
  });
});
