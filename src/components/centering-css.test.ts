// S2.6 T8 (AC-4, AC-6). The landing's desktop grid is centred and whole from
// 768 px (RL-6). Below 1024 px the card art stays top-aligned, so a skeleton
// giving way to a panel moves nothing (F2 §UI; critique LC-1); from 1024 px
// S2.10 centres it against a reserved column height (T3, T4). The landing
// keeps S2.5's 768 px stack (critique LC-2). The pixel checks are T11 and
// T12 in the S2.6 plan's Results; these pin the CSS that produces them.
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
const DESKTOP = "@media (min-width: 1024px)";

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

describe("art placement (T8, AC-4, critique LC-1; S2.10 T3)", () => {
  // S2.10 (S2.10d4) closes S2.6 R-1 with option (b): from 1024 px the art
  // is centred against a result column of reserved height, so the skeleton
  // and the landed panel share one column height and the art holds still.
  // Below 1024 px nothing aligns it by the column's height.
  test("the art is centred only from 1024 px", () => {
    const aligned = extractRules(RESULT_CSS)
      .filter((r) => /\.mm-card-art\b/.test(r.selector))
      .flatMap((r) =>
        r.declarations
          .filter((d) =>
            /^(align-self|place-self|margin-top|margin-block)$/.test(
              d.property,
            ),
          )
          .map((d) =>
            `${r.atRules.join(" ")} ${r.selector} { ${d.property}: ${d.value} }`.trim(),
          ),
      );
    expect(aligned).toEqual([`${DESKTOP} .mm-card-art { align-self: center }`]);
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

// S2.10 T4 (AC-6): the reserve makes heights match by adding space, never by
// hiding content. overflow-wrap is allowed: it wraps, it does not hide.
describe("nothing is hidden to fit the reserve (S2.10 T4)", () => {
  test("no column, panel, heading, data or chip rule clips, clamps or caps height", () => {
    const hiding = extractRules(RESULT_CSS)
      .filter((r) =>
        /mm-result-main|mm-rec-|mm-card-heading|mm-card-name|mm-card-set|mm-data-|mm-category-chips/.test(
          r.selector,
        ),
      )
      .flatMap((r) =>
        r.declarations
          .filter((d) =>
            /^(max-height|overflow|overflow-x|overflow-y|line-clamp|-webkit-line-clamp|text-overflow)$/.test(
              d.property,
            ),
          )
          .map((d) =>
            `${r.atRules.join(" ")} ${r.selector} { ${d.property}: ${d.value} }`.trim(),
          ),
      );
    expect(hiding).toEqual([]);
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

describe("breakpoint (T8, AC-6, critique LC-2)", () => {
  // At 768 x 1024 the centred desktop grid renders at 0.536 scale: 8 px form
  // text and 22.5 px targets, under WCAG 2.5.8. The landing keeps S2.5's
  // stack through 768 px until Josh rules (Deviation 3).
  test("landing.css's only width query is S2.5's (max-width: 768px) stack", () => {
    const widthQueries = extractAtRules(LANDING_CSS)
      .map((a) => a.replace(/\s+/g, " "))
      .filter((a) => /^@media\b/.test(a) && /width/.test(a));
    expect(widthQueries).toEqual(["@media (max-width: 768px)"]);
  });
});
