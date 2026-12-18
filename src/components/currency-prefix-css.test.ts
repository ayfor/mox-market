// The persistent "$" prefix's CSS contract (PgoXfkalOERL; Josh 2026-12-13):
// the sign can be neither clicked nor selected, every colour is a token,
// and each of the three price fields places it at its own padding, colour
// and font, with the wrapper taking the input's place in its row.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  extractRules,
  LITERAL_COLOUR,
} from "../../tests/helpers/site-footer-css";

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const MOBILE = "@media (max-width: 767px)";
/** landing.css's one breakpoint (S2.5). */
const LANDING_MOBILE = "@media (max-width: 768px)";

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

const SHARED = read("src/components/currency-prefix.css");
const LANDING = read("src/app/landing.css");
const ENTRY = read("src/components/entry-form.css");
const DOCK = read("src/components/price-dock.css");

describe("currency-prefix.css", () => {
  test("the sign is out of the pointer's and the selection's way", () => {
    const sign = declared(SHARED, ".mm-currency-prefix");
    expect(sign.position).toBe("absolute");
    expect(sign["pointer-events"]).toBe("none");
    expect(sign["user-select"]).toBe("none");
    expect(sign["-webkit-user-select"]).toBe("none");
    expect(sign.color).toBe("var(--currency-colour)");
    expect(sign.font).toBe("var(--currency-font)");
  });

  test("the input fills the wrapper, its text starting past the sign", () => {
    expect(declared(SHARED, ".mm-currency-field").position).toBe("relative");
    const input = declared(SHARED, ".mm-currency-field > input");
    expect(input.width).toBe("100%");
    expect(input["padding-inline-start"]).toBe(
      "calc(var(--currency-inset) + var(--currency-advance))",
    );
  });

  test("no literal colour in the shared rules or the three fields' settings", () => {
    const rules = [
      ...extractRules(SHARED),
      ...extractRules(LANDING).filter((r) =>
        r.selector.includes("landing-form-price"),
      ),
      ...extractRules(ENTRY).filter((r) =>
        r.selector.includes("mm-price-field"),
      ),
      ...extractRules(DOCK).filter((r) =>
        r.selector.includes("mm-price-dock-currency"),
      ),
    ];
    expect(rules.length).toBeGreaterThanOrEqual(6);
    for (const rule of rules)
      for (const d of rule.declarations)
        expect(
          d.value.replace(/var\(\s*--[\w-]+/g, "var("),
          `${rule.selector} ${d.property}`,
        ).not.toMatch(LITERAL_COLOUR);
  });

  test.each([
    [
      "landing, desktop",
      LANDING,
      ".landing-form-price",
      [],
      "18px",
      "var(--fg-placeholder-on-light)",
      "400 14px/1 var(--font-sans)",
    ],
    [
      "/evaluate and the result page, desktop",
      ENTRY,
      ".mm-price-field",
      [],
      "14px",
      "var(--fg-placeholder-on-light)",
      "400 15px/1 var(--font-sans)",
    ],
    [
      "the price dock (phones only)",
      DOCK,
      ".mm-price-dock-currency",
      [MOBILE],
      "16px",
      "var(--fg-secondary)",
      "400 16px/1 var(--font-sans)",
    ],
  ])(
    "%s: the sign sits at the input's padding, in its placeholder colour and font",
    (_name, css, selector, at, inset, colour, font) => {
      const rule = declared(css, selector, at);
      expect(rule["--currency-inset"]).toBe(inset);
      expect(rule["--currency-colour"]).toBe(colour);
      expect(rule["--currency-font"]).toBe(font);
    },
  );

  test("phones: the landing and entry signs take the 16 px fields' font", () => {
    expect(
      declared(LANDING, ".landing-form-price", [LANDING_MOBILE])[
        "--currency-font"
      ],
    ).toBe("400 16px/1 var(--font-sans)");
    const entry = declared(ENTRY, ".mm-price-field", [MOBILE]);
    expect(entry["--currency-font"]).toBe("400 16px/1 var(--font-sans)");
    expect(entry["--currency-colour"]).toBe("var(--mox-grey-olive)");
  });

  test("the landing wrapper takes the price field's 110 px flex slot, and a full row on phones (S2.12 T12)", () => {
    expect(declared(LANDING, ".landing-form-price").flex).toBe("0 0 110px");
    expect(
      declared(LANDING, ".landing-form-price", [LANDING_MOBILE]).flex,
    ).toBe("1 1 100%");
    expect(LANDING).not.toMatch(/\.landing-form-input\.price\s*\{/);
  });
});
