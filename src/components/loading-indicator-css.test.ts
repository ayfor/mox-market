// S2.7 T2 to T4 (AC-4, AC-5, AC-7; S2.7d3, S2.7d10): the indicator's delay
// lives in CSS, so a request that settles inside 300 ms never paints it;
// under reduced motion it is revealed but never spins; it takes tokens only,
// and its arc reaches 3:1 against every ground it sits on. jsdom loads no
// CSS, so these read the stylesheets with S2.2's at-rule aware reader.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  contrastRatio,
  extractRules,
  LITERAL_COLOUR,
  parseColor,
  parseTokens,
  resolveVars,
  type Rgba,
} from "../../tests/helpers/site-footer-css";

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

const TOKENS = parseTokens(read("src/app/tokens.css"));
const INDICATOR_CSS = read("src/components/loading-indicator.css");
const COMBOBOX_CSS = read("src/components/card-combobox.css");
const SET_CSS = read("src/components/set-select.css");
const RESULT_CSS = read("src/app/[card]/result.css");
const REDUCED = "@media (prefers-reduced-motion: reduce)";
const MOBILE = "@media (max-width: 767px)";

/** The declarations of `selector` (exact) under exactly `atRules`, last wins. */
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

/** The comma-separated layers of an `animation` value. */
const animationsOf = (value: string | undefined) =>
  (value ?? "")
    .split(/,(?![^(]*\))/)
    .map((a) => a.trim().replace(/\s+/g, " "))
    .filter(Boolean);

/** A colour token or value as an opaque-or-alpha colour. */
function colourOf(raw: string): Rgba {
  const resolved = resolveVars(raw, TOKENS);
  expect(resolved.unresolved, raw).toEqual([]);
  const c = parseColor(resolved.value);
  expect(c, `${raw} → ${resolved.value}`).not.toBeNull();
  return c!;
}

/** A background value's layers, top first, each as one colour. */
function layersOf(background: string): Rgba[] {
  const { value, unresolved } = resolveVars(background, TOKENS);
  expect(unresolved, background).toEqual([]);
  return value.split(/,(?![^(]*\))(?![^(]*\([^)]*\)\))/).map((layer) => {
    const flat = /^linear-gradient\((.*)\)$/.exec(layer.trim());
    const stop = flat ? flat[1].split(/,(?![^(]*\))/)[0] : layer;
    const c = parseColor(stop.trim());
    expect(c, layer).not.toBeNull();
    return c!;
  });
}

/** `layers` (top first) painted over an opaque ground. */
function paint(layers: Rgba[], ground: Rgba): Rgba {
  let out = ground;
  for (const layer of [...layers].reverse()) {
    const mix = (f: number, b: number) => f * layer.a + b * (1 - layer.a);
    out = {
      r: mix(layer.r, out.r),
      g: mix(layer.g, out.g),
      b: mix(layer.b, out.b),
      a: 1,
    };
  }
  return out;
}

/** The one reveal layer: 1 ms long, starting after the delay token, held. */
const REVEAL =
  "mm-loading-reveal 1ms linear var(--loading-indicator-delay) forwards";

/** An animation layer's time values in order: duration, then delay. */
const timesOf = (layer: string) =>
  layer
    .split(" ")
    .filter((t) => /^-?[\d.]+m?s$/.test(t) || /^var\(--[\w-]*delay\)$/.test(t));

const grey = (v: number): Rgba => ({ r: v, g: v, b: v, a: 1 });

describe("tokens and reveal (T2, AC-4)", () => {
  test("tokens.css defines the delay and the size", () => {
    expect(TOKENS.get("--loading-indicator-delay")).toBe("300ms");
    expect(TOKENS.get("--loading-indicator-size")).toBe("16px");
  });

  test(".mm-loading-indicator starts transparent, sized by the token, round, revealed after the delay and spinning", () => {
    const rule = declared(INDICATOR_CSS, ".mm-loading-indicator");
    expect(rule.opacity).toBe("0");
    expect(rule.width).toBe("var(--loading-indicator-size)");
    expect(rule.height).toBe("var(--loading-indicator-size)");
    expect(rule["border-radius"]).toBe("50%");
    const layers = animationsOf(rule.animation);
    // Critique S27-TEST-1: the token must sit in the delay slot (the second
    // time value), with a near-instant duration, so the indicator is fully
    // transparent until 300 ms and opaque from then; as the duration it
    // would fade in from 0 ms.
    expect(layers).toEqual([REVEAL, "mm-loading-spin 800ms linear infinite"]);
    expect(timesOf(layers[0])).toEqual([
      "1ms",
      "var(--loading-indicator-delay)",
    ]);
  });

  // Critique S27-RACE-1: a resumed indicator counts both layers from the
  // wait's start; two classes, so it also outranks the REDUCED rule.
  test("a resumed indicator shifts both layers back by the elapsed time, at every motion setting", () => {
    const resumed = ".mm-loading-indicator.mm-loading-indicator--resumed";
    expect(declared(INDICATOR_CSS, resumed)).toEqual({
      "animation-delay":
        "calc(var(--loading-indicator-delay) - var(--loading-indicator-elapsed)), calc(0ms - var(--loading-indicator-elapsed))",
    });
    expect(declared(INDICATOR_CSS, resumed, [REDUCED])).toEqual({});
  });

  test("the reveal ends at opacity 1 and the spin at a full turn", () => {
    expect(
      declared(INDICATOR_CSS, "to", ["@keyframes mm-loading-reveal"]).opacity,
    ).toBe("1");
    expect(
      declared(INDICATOR_CSS, "to", ["@keyframes mm-loading-spin"]).transform,
    ).toBe("rotate(360deg)");
  });
});

describe("reduced motion (T3, AC-5)", () => {
  test("under reduced motion the indicator is still revealed after the delay, and never spins", () => {
    const layers = animationsOf(
      declared(INDICATOR_CSS, ".mm-loading-indicator", [REDUCED]).animation,
    );
    expect(layers).toEqual([REVEAL]);
    expect(timesOf(layers[0])).toEqual([
      "1ms",
      "var(--loading-indicator-delay)",
    ]);
  });

  test("no rule under reduced motion, in any stylesheet the indicator sits in, names the spin", () => {
    for (const css of [INDICATOR_CSS, COMBOBOX_CSS, SET_CSS, RESULT_CSS]) {
      for (const rule of extractRules(css)) {
        if (!rule.atRules.includes(REDUCED)) continue;
        for (const d of rule.declarations) {
          expect(`${rule.selector} { ${d.property}: ${d.value} }`).not.toMatch(
            /mm-loading-spin/,
          );
        }
      }
    }
  });

  test("the skeleton's reduced-motion block is unchanged", () => {
    for (const selector of [
      ".mm-skeleton-block",
      ".mm-skeleton-tile",
      ".mm-skeleton-chips",
    ]) {
      expect(declared(RESULT_CSS, selector, [REDUCED]).animation).toBe("none");
    }
  });
});

describe("tokens only and contrast (T4, AC-7)", () => {
  /** Every rule, at any at-rule depth, whose selector reaches the indicator. */
  const indicatorRules = () =>
    [INDICATOR_CSS, COMBOBOX_CSS, SET_CSS, RESULT_CSS].flatMap((css) =>
      extractRules(css).filter(
        (r) =>
          r.selector.includes("mm-loading-indicator") ||
          r.atRules.some((a) => a.startsWith("@keyframes mm-loading")),
      ),
    );

  test("no declaration on an indicator rule is a literal colour", () => {
    const rules = indicatorRules();
    expect(rules.length).toBeGreaterThanOrEqual(5);
    for (const rule of rules) {
      for (const { property, value } of rule.declarations) {
        expect(`${rule.selector} { ${property}: ${value} }`).not.toMatch(
          LITERAL_COLOUR,
        );
      }
    }
  });

  test("the arc and the track resolve through the tokens", () => {
    const base = declared(INDICATOR_CSS, ".mm-loading-indicator");
    expect(base["border-top-color"]).toBe("var(--fg-secondary)");
    expect(base.border).toBe("2px solid var(--glass-stroke-strong)");
    for (const raw of [
      base["border-top-color"],
      "var(--glass-stroke-strong)",
      "var(--fg-placeholder-on-light)",
    ]) {
      expect(resolveVars(raw, TOKENS).unresolved).toEqual([]);
    }
  });

  const WHITE = colourOf("var(--mox-white)");
  const ON_LIGHT = colourOf("var(--fg-placeholder-on-light)");
  const SECONDARY = colourOf("var(--fg-secondary)");
  const BG_BASE = colourOf("var(--bg-base)");
  // S2.6 T3 (legibility-css.test.ts): the brightest app grain ground is 20.3.
  const BRIGHTEST_GRAIN = grey(20.3);

  test("on the white card fields the arc is about 5.16:1", () => {
    const arc = paint([ON_LIGHT], WHITE);
    const ratio = contrastRatio(arc, WHITE);
    expect(ratio).toBeGreaterThanOrEqual(3);
    expect(ratio).toBeCloseTo(5.16, 1);
  });

  test("on --glass-surface over the brightest grain (MOBILE card field, every selector button) the arc is about 4.9:1", () => {
    const ground = paint(layersOf("var(--glass-surface)"), BRIGHTEST_GRAIN);
    const ratio = contrastRatio(SECONDARY, ground);
    expect(ratio).toBeGreaterThanOrEqual(3);
    expect(ratio).toBeCloseTo(4.88, 1);
  });

  test("on the skeleton's selector slot (--glass-fill-strong over --bg-base) the arc is at least 3:1", () => {
    const ground = paint([colourOf("var(--glass-fill-strong)")], BG_BASE);
    const ratio = contrastRatio(SECONDARY, ground);
    expect(ratio).toBeGreaterThanOrEqual(3);
    // Recorded in the plan's Results (T4).
    expect(ratio).toBeCloseTo(4.95, 1);
  });

  // Critique A11Y-1: under reduced motion the arc stands still, so the ring
  // must read as a ring on its own. The glass track (white at 15%) vanishes
  // on Mox White, which left a bare grey tick; the white fields take the
  // light-ground mirror of that track, at least as visible as the glass
  // track is on glass, and the arc stays 3:1 against it.
  test("on the white card fields the track shows as the glass track does on glass, and the arc stands out from it", () => {
    const white = declared(
      COMBOBOX_CSS,
      ".mm-combobox-indicator-slot > .mm-loading-indicator",
    );
    expect(white["border-color"]).toBe("var(--stroke-strong-on-light)");
    const track = paint([colourOf(white["border-color"])], WHITE);
    const glassGround = paint(
      layersOf("var(--glass-surface)"),
      BRIGHTEST_GRAIN,
    );
    const glassTrack = paint(
      [colourOf("var(--glass-stroke-strong)")],
      glassGround,
    );
    const glassRatio = contrastRatio(glassTrack, glassGround);
    expect(contrastRatio(track, WHITE)).toBeGreaterThanOrEqual(
      glassRatio - 0.05,
    );
    expect(
      contrastRatio(paint([ON_LIGHT], WHITE), track),
    ).toBeGreaterThanOrEqual(3);
    // MOBILE's glass .mm-input goes back to the glass track.
    expect(
      declared(
        COMBOBOX_CSS,
        ".mm-combobox-field > .mm-input ~ .mm-combobox-indicator-slot > .mm-loading-indicator",
        [MOBILE],
      )["border-color"],
    ).toBe("var(--glass-stroke-strong)");
  });

  test("each context takes its arc: white fields the light placeholder, MOBILE's glass .mm-input the secondary", () => {
    expect(
      declared(
        COMBOBOX_CSS,
        ".mm-combobox-indicator-slot > .mm-loading-indicator",
      )["border-top-color"],
    ).toBe("var(--fg-placeholder-on-light)");
    expect(
      declared(
        COMBOBOX_CSS,
        ".mm-combobox-field > .mm-input ~ .mm-combobox-indicator-slot > .mm-loading-indicator",
        [MOBILE],
      )["border-top-color"],
    ).toBe("var(--fg-secondary)");
  });
});
