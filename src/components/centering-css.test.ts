// S2.6 T8 (AC-4, AC-6): the card art centres against the result column, and
// the landing's desktop grid is centred and whole from 768 px (RL-6), so the
// landing returns to the app's one breakpoint. The pixel checks are T10 and
// T12 in the plan's Results; these pin the CSS that produces them.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  extractAtRules,
  extractRules,
} from "../../tests/helpers/site-footer-css";

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const RESULT_CSS = read("src/app/[card]/result.css");
const LANDING_CSS = read("src/app/landing.css");
const MOBILE = "@media (max-width: 767px)";

/** Every declaration of `selector` under exactly `atRules`, in source order. */
function declarations(css: string, selector: string, atRules: string[] = []) {
  return extractRules(css)
    .filter(
      (r) =>
        r.atRules.join("|") === atRules.join("|") &&
        r.selector.split(",").some((s) => s.trim() === selector),
    )
    .flatMap((r) => r.declarations);
}
const last = (
  css: string,
  selector: string,
  property: string,
  atRules: string[] = [],
) =>
  declarations(css, selector, atRules)
    .filter((d) => d.property === property)
    .at(-1)?.value;

describe("art centring (T8, AC-4)", () => {
  test("outside any @media the art centres vertically in its row", () => {
    expect(last(RESULT_CSS, ".mm-card-art", "align-self")).toBe("center");
  });

  test("the grid keeps its two columns and start alignment, so the result column does not move", () => {
    expect(last(RESULT_CSS, ".mm-result-grid", "align-items")).toBe("start");
    expect(last(RESULT_CSS, ".mm-result-grid", "grid-template-columns")).toBe(
      "244px minmax(0, 1fr)",
    );
  });

  test("on phones the art keeps S2.5's 220 px and horizontal centring", () => {
    expect(last(RESULT_CSS, ".mm-card-art", "width", [MOBILE])).toBe("220px");
    expect(last(RESULT_CSS, ".mm-card-art", "justify-self", [MOBILE])).toBe(
      "center",
    );
    expect(
      last(RESULT_CSS, ".mm-result-grid", "grid-template-columns", [MOBILE]),
    ).toBe("minmax(0, 1fr)");
  });
});

describe("RL-6 (T8, AC-6)", () => {
  const page = () => declarations(LANDING_CSS, ".landing-page");

  test(".landing-page centres its track with an unsafe centre after a plain fallback, on both axes (S2.6d5)", () => {
    for (const property of ["justify-content", "align-content"]) {
      const values = page()
        .filter((d) => d.property === property)
        .map((d) => d.value);
      expect(values, property).toEqual(["center", "unsafe center"]);
    }
  });

  test("the grid's scale is unchanged", () => {
    expect(last(LANDING_CSS, ".landing-grid", "transform")).toBe(
      "scale(min(1.4, var(--landing-scale-w), var(--landing-scale-h)))",
    );
    expect(last(LANDING_CSS, ".landing-grid", "transform-origin")).toBe(
      "center center",
    );
    expect(last(LANDING_CSS, ".landing-grid", "width")).toBe("1344px");
    expect(last(LANDING_CSS, ".landing-grid", "height")).toBe("804px");
  });

  test("the page still clips the unscaled track's overflow, so nothing scrolls", () => {
    expect(last(LANDING_CSS, ".landing-page", "overflow")).toBe("hidden");
  });
});

describe("breakpoint (T8, AC-6)", () => {
  test("landing.css's only width query is (max-width: 767px)", () => {
    const widthQueries = extractAtRules(LANDING_CSS)
      .map((a) => a.replace(/\s+/g, " "))
      .filter((a) => /^@media\b/.test(a) && /width/.test(a));
    expect(widthQueries).toEqual([MOBILE]);
  });
});
