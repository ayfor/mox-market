// S2.6 T1 to T6 (AC-1, AC-2, AC-3, AC-5): field and panel legibility over the
// grain. Every field, selector, open list, sheet and glass panel on /,
// /evaluate and the result page is either opaque or the one dense glass
// surface (S2.6d2) with the token blur; text and placeholders meet WCAG AA
// over both grain extremes; every value is a tokens.css token. jsdom loads no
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

const MOBILE = "@media (max-width: 767px)";

const FILES = {
  tokens: "src/app/tokens.css",
  landing: "src/app/landing.css",
  result: "src/app/[card]/result.css",
  evaluate: "src/app/evaluate/evaluate.css",
  entry: "src/components/entry-form.css",
  selection: "src/components/selection-controls.css",
  dock: "src/components/price-dock.css",
  set: "src/components/set-select.css",
  combobox: "src/components/card-combobox.css",
  nav: "src/components/nav-bar.css",
} as const;
type FileKey = keyof typeof FILES;
const CSS = Object.fromEntries(
  Object.entries(FILES).map(([k, f]) => [k, read(f)]),
) as Record<FileKey, string>;
const TOKENS = parseTokens(CSS.tokens);

/** The declarations of `selector` (one of a rule's selector list, exactly) under exactly `atRules`, last wins. */
function declared(
  file: FileKey,
  selector: string,
  atRules: string[] = [],
): Record<string, string> {
  return extractRules(CSS[file])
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

const SURFACE = "var(--glass-surface)";
const BLUR = "blur(var(--glass-blur))";

type Row = {
  file: FileKey;
  selector: string;
  mobile?: boolean;
  /** The background declared; undefined means the rule declares none. */
  background: string | undefined;
  /** The backdrop blur declared; undefined means none needed (opaque). */
  blur?: string;
  /** What lies under the surface when it is not the page grain. */
  over?: string;
  /** The ::placeholder colour, for fields. */
  placeholder?: string;
  /** Ground: the grain opacity of the route the surface sits on. */
  route: "landing" | "app";
};

// The Surfaces table of docs/plans/S2.6-legibility-centering.md.
const SURFACES: Row[] = [
  {
    file: "entry",
    selector: ".mm-form-panel",
    background: SURFACE,
    blur: BLUR,
    route: "app",
  },
  {
    file: "entry",
    selector: ".mm-input",
    background: "var(--mox-white)",
    placeholder: "var(--fg-placeholder-on-light)",
    route: "app",
  },
  {
    file: "entry",
    selector: ".mm-input",
    mobile: true,
    background: SURFACE,
    blur: BLUR,
    placeholder: "var(--mox-grey-olive)",
    route: "app",
  },
  {
    file: "landing",
    selector: ".landing-form-input",
    background: "var(--mox-white)",
    placeholder: "var(--fg-placeholder-on-light)",
    route: "landing",
  },
  {
    file: "selection",
    selector: ".mm-selector-button",
    background: SURFACE,
    blur: BLUR,
    route: "app",
  },
  {
    file: "selection",
    selector: ".mm-selector-button[data-hover]",
    background: "var(--glass-surface-hover)",
    route: "app",
  },
  {
    file: "selection",
    selector: ".mm-selector--printing .mm-selector-button",
    mobile: true,
    background: SURFACE,
    route: "app",
  },
  {
    file: "selection",
    selector: ".mm-finish-toggles",
    mobile: true,
    background: SURFACE,
    blur: BLUR,
    route: "app",
  },
  {
    file: "selection",
    selector: ".mm-selector-options",
    background: "var(--bg-base)",
    route: "app",
  },
  // The printing sheet and the Set list inherit .mm-selector-options' opaque
  // background: neither rule declares its own.
  {
    file: "selection",
    selector: ".mm-selector--printing .mm-selector-options",
    mobile: true,
    background: undefined,
    route: "app",
  },
  {
    file: "set",
    selector: ".mm-selector-options.mm-set-options",
    background: undefined,
    route: "app",
  },
  {
    file: "combobox",
    selector: ".mm-combobox-options",
    background: "var(--mox-onyx)",
    route: "app",
  },
  {
    file: "result",
    selector: ".mm-rec-panel",
    background: SURFACE,
    blur: BLUR,
    route: "app",
  },
  {
    file: "result",
    selector: ".mm-result-message",
    background: SURFACE,
    blur: BLUR,
    route: "app",
  },
  {
    file: "result",
    selector: ".mm-stale-banner",
    background:
      "linear-gradient(var(--bg-ruby-soft), var(--bg-ruby-soft)), var(--panel-base)",
    blur: BLUR,
    route: "app",
  },
  {
    file: "dock",
    selector: ".mm-price-dock",
    mobile: true,
    background: "var(--bg-base)",
    blur: BLUR,
    route: "app",
  },
  {
    file: "dock",
    selector: ".mm-price-dock-input",
    mobile: true,
    background: "var(--glass-fill-strong)",
    over: "var(--bg-base)",
    route: "app",
  },
  {
    file: "landing",
    selector: ".landing-panel-left::after",
    background: "var(--panel-art-tint)",
    blur: BLUR,
    route: "landing",
  },
];

const at = (row: Row) => (row.mobile ? [MOBILE] : []);
const label = (row: Row) =>
  `${FILES[row.file]} ${row.mobile ? "MOBILE " : ""}${row.selector}`;

// --- colour helpers -------------------------------------------------------

const grey = (v: number): Rgba => ({ r: v, g: v, b: v, a: 1 });

function colourOf(raw: string): Rgba {
  const resolved = resolveVars(raw, TOKENS);
  expect(resolved.unresolved, raw).toEqual([]);
  const c = parseColor(resolved.value);
  expect(c, `${raw} → ${resolved.value}`).not.toBeNull();
  return c!;
}

/** A background value's layers, top first, each as one colour. */
function layersOf(background: string): Rgba[] {
  const value = resolveVars(background, TOKENS);
  expect(value.unresolved, background).toEqual([]);
  const layers: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.value.length; i++) {
    const ch = value.value[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) {
      layers.push(value.value.slice(start, i).trim());
      start = i + 1;
    }
  }
  layers.push(value.value.slice(start).trim());
  return layers.map((layer) => {
    const gradient = /^linear-gradient\((.*)\)$/.exec(layer);
    if (gradient) {
      // A flat gradient: one colour stop repeated, so the layer is one colour.
      const stops = gradient[1].split(/,(?![^(]*\))/).map((s) => s.trim());
      const colours = stops.map((s) => parseColor(s));
      expect(
        colours.every((c) => c !== null),
        layer,
      ).toBe(true);
      expect(new Set(stops).size, `${layer} is flat`).toBe(1);
      return colours[0]!;
    }
    const c = parseColor(layer);
    expect(c, layer).not.toBeNull();
    return c!;
  });
}

/** The layers painted top-first over `ground`, with the total alpha of the stack. */
function paint(layers: Rgba[], ground: Rgba) {
  let out = ground;
  let clear = 1;
  for (const layer of [...layers].reverse()) {
    const mix = (f: number, b: number) => f * layer.a + b * (1 - layer.a);
    out = {
      r: mix(layer.r, out.r),
      g: mix(layer.g, out.g),
      b: mix(layer.b, out.b),
      a: 1,
    };
    clear *= 1 - layer.a;
  }
  return { colour: out, alpha: 1 - clear };
}

// --- T3: the grain grounds --------------------------------------------------

/** W3C Compositing and Blending Level 1, soft-light, one channel in 0..1. */
function softLight(cb: number, cs: number): number {
  if (cs <= 0.5) return cb - (1 - 2 * cs) * cb * (1 - cb);
  const d = cb <= 0.25 ? ((16 * cb - 12) * cb + 4) * cb : Math.sqrt(cb);
  return cb + (2 * cs - 1) * (d - cb);
}

const ONYX = colourOf("var(--mox-onyx)");

/** The grain overlay's opacity from a stylesheet's ::before rule. */
function grainOpacity(file: FileKey, selector: string): number {
  const rule = declared(file, selector);
  expect(rule.background, `${selector} is the grain`).toMatch(
    /grain-texture\.png/,
  );
  expect(rule["mix-blend-mode"]).toBe("soft-light");
  return Number(rule.opacity);
}

/** The 8-bit ground under a black and a white grain pixel. */
function grounds(opacity: number): [number, number] {
  const cb = ONYX.r / 255;
  const at = (cs: number) =>
    (1 - opacity) * ONYX.r + opacity * 255 * softLight(cb, cs);
  return [at(0), at(1)];
}

const APP_OPACITY = grainOpacity("result", ".mm-app::before");
const LANDING_OPACITY = grainOpacity("landing", ".landing-page::before");
const GROUND = {
  app: grounds(APP_OPACITY),
  landing: grounds(LANDING_OPACITY),
};

describe("tokens (T1, AC-3, AC-5)", () => {
  test("tokens.css defines the dense surface, its hover, the light placeholder and the art tint, exactly", () => {
    expect(TOKENS.get("--glass-surface")).toBe(
      "linear-gradient(var(--glass-fill-strong), var(--glass-fill-strong)), var(--panel-base)",
    );
    expect(TOKENS.get("--glass-surface-hover")).toBe(
      "linear-gradient(var(--bg-amethyst-12), var(--bg-amethyst-12)), var(--panel-base)",
    );
    expect(TOKENS.get("--fg-placeholder-on-light")).toBe(
      "rgba(12, 12, 12, 0.6)",
    );
    expect(TOKENS.get("--panel-art-tint")).toBe("rgba(12, 12, 12, 0.59)");
  });

  test("--panel-base and --glass-blur are unchanged", () => {
    expect(TOKENS.get("--panel-base")).toBe("rgba(12, 12, 12, 0.88)");
    expect(TOKENS.get("--glass-blur")).toBe("16px");
  });

  test("the new tokens stay inside the palette: Onyx, white glass and Amethyst only (AC-5)", () => {
    const palette = ["--mox-onyx", "--mox-white", "--mox-amethyst"].map((t) =>
      colourOf(`var(${t})`),
    );
    const white = grey(255);
    for (const name of [
      "--glass-surface",
      "--glass-surface-hover",
      "--fg-placeholder-on-light",
      "--stroke-on-light",
      "--panel-art-tint",
    ]) {
      for (const layer of layersOf(`var(${name})`)) {
        const rgb = [layer.r, layer.g, layer.b].join(",");
        expect(
          [...palette, white].map((p) => [p.r, p.g, p.b].join(",")),
          `${name}: ${rgb}`,
        ).toContain(rgb);
      }
    }
  });
});

/** A value with every var() name removed, so a token named after a colour is not a literal. */
const stripNames = (value: string) =>
  value.replace(/var\(\s*--[\w-]+/g, "var(");

describe("surfaces (T2, AC-1, AC-3)", () => {
  test.each(SURFACES.map((row) => [label(row), row] as const))(
    "%s has the table's background and blur",
    (_name, row) => {
      const rule = declared(row.file, row.selector, at(row));
      expect(Object.keys(rule).length, "the rule exists").toBeGreaterThan(0);
      expect(rule.background).toBe(row.background);
      expect(rule["background-color"]).toBeUndefined();
      if (row.blur !== undefined) {
        expect(rule["backdrop-filter"]).toBe(row.blur);
        expect(rule["-webkit-backdrop-filter"]).toBe(rule["backdrop-filter"]);
      } else {
        expect(rule["backdrop-filter"]).toBeUndefined();
      }
      if (row.placeholder !== undefined) {
        const ph = declared(row.file, `${row.selector}::placeholder`, at(row));
        expect(ph.color).toBe(row.placeholder);
      }
    },
  );

  test("the mobile toggle group takes the field radius", () => {
    expect(
      declared("selection", ".mm-finish-toggles", [MOBILE])["border-radius"],
    ).toBe("var(--mox-radius-md)");
  });

  test("no surface's colour, border or blur holds a literal, at any at-rule depth", () => {
    const COLOURED = new Set([
      "background",
      "background-color",
      "backdrop-filter",
      "-webkit-backdrop-filter",
      "color",
      "border",
    ]);
    const selectors = new Set(SURFACES.map((r) => r.selector));
    let checked = 0;
    for (const file of Object.keys(FILES) as FileKey[]) {
      for (const rule of extractRules(CSS[file])) {
        const parts = rule.selector.split(",").map((s) => s.trim());
        const hit = parts.some(
          (s) =>
            selectors.has(s) || selectors.has(s.replace(/::placeholder$/, "")),
        );
        if (!hit) continue;
        for (const { property, value } of rule.declarations) {
          const where = `${FILES[file]} ${rule.atRules.join(" ")} ${rule.selector} { ${property}: ${value} }`;
          expect(value, where).not.toMatch(/blur\(\s*\d/);
          if (!COLOURED.has(property)) continue;
          checked++;
          // A token's own name is not a literal: "var(--mox-white)" names
          // white without writing it, so names are dropped before the match.
          expect(stripNames(value), where).not.toMatch(LITERAL_COLOUR);
        }
      }
    }
    expect(checked).toBeGreaterThan(SURFACES.length);
  });

  test("self-test: token names pass the literal check, literals still fail", () => {
    expect(stripNames("1px solid var(--mox-white)")).not.toMatch(
      LITERAL_COLOUR,
    );
    expect(stripNames("1px solid rgba(12, 12, 12, 0.05)")).toMatch(
      LITERAL_COLOUR,
    );
    expect(stripNames("var(--x, white)")).toMatch(LITERAL_COLOUR);
  });

  test("self-test: the literal blur pattern catches a length and passes the token", () => {
    expect("blur(12px)").toMatch(/blur\(\s*\d/);
    expect("blur( 8px)").toMatch(/blur\(\s*\d/);
    expect(BLUR).not.toMatch(/blur\(\s*\d/);
  });
});

describe("grain grounds (T3, AC-1)", () => {
  test("the grain opacities are 0.28 on the app routes and 0.3 on the landing", () => {
    expect(APP_OPACITY).toBe(0.28);
    expect(grainOpacity("evaluate", ".mm-app::before")).toBe(0.28);
    expect(LANDING_OPACITY).toBe(0.3);
  });

  test("soft-light gives Onyx² for a black grain pixel and D(Onyx) for a white one", () => {
    const cb = ONYX.r / 255;
    expect(softLight(cb, 0) * 255).toBeCloseTo(0.566, 2);
    expect(softLight(cb, 1) * 255).toBeCloseTo(41.65, 1);
    expect(softLight(cb, 0.5)).toBeCloseTo(cb, 10);
  });

  test("the ground runs from 8.8 to 20.3 (0.28) and from 8.6 to 20.9 (0.3)", () => {
    const [appDark, appBright] = GROUND.app;
    const [landDark, landBright] = GROUND.landing;
    expect(Math.abs(appDark - 8.8)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(appBright - 20.3)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(landDark - 8.6)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(landBright - 20.9)).toBeLessThanOrEqual(0.1);
  });
});

/** A row's background stack, with what it lies over when that is not the grain. */
function stackOf(row: Row): Rgba[] {
  // The background the stylesheet declares, not the table's copy of it, so a
  // regression in the CSS fails T4 and T5 as well as T2.
  const css = declared(row.file, row.selector, at(row)).background;
  expect(css, label(row)).toBeDefined();
  const own = layersOf(css!);
  return row.over === undefined ? own : [...own, ...layersOf(row.over)];
}

const DARK_ROWS = SURFACES.filter(
  (r) =>
    r.background !== undefined &&
    r.background !== "var(--mox-white)" &&
    r.selector !== ".landing-panel-left::after",
);

describe("contrast (T4, AC-2)", () => {
  const PRIMARY = colourOf("var(--fg-primary)");
  const SECONDARY = colourOf("var(--fg-secondary)");
  const GREY_OLIVE = colourOf("var(--mox-grey-olive)");
  const WHITE = colourOf("var(--mox-white)");
  const ON_LIGHT = colourOf("var(--fg-placeholder-on-light)");
  const DARKEST = Math.min(GROUND.app[0], GROUND.landing[0]);
  const BRIGHTEST = Math.max(GROUND.app[1], GROUND.landing[1]);

  test.each(DARK_ROWS.map((row) => [label(row), row] as const))(
    "%s: primary, secondary and the dark-field placeholder are at least 4.5:1 over both grounds",
    (_name, row) => {
      for (const g of [DARKEST, BRIGHTEST]) {
        const bg = paint(stackOf(row), grey(g)).colour;
        expect(
          contrastRatio(PRIMARY, bg),
          `primary over ${g}`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(SECONDARY, bg),
          `secondary over ${g}`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(GREY_OLIVE, bg),
          `placeholder over ${g}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  test("the minimum: secondary on --glass-surface over the bright ground is about 4.88:1", () => {
    const bg = paint(layersOf(SURFACE), grey(GROUND.app[1])).colour;
    const ratio = contrastRatio(SECONDARY, bg);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
    expect(ratio).toBeCloseTo(4.88, 1);
  });

  // The plan estimated 3.54:1 for Grey Olive on White; computed from the
  // tokens it is 3.49:1 (Results, T4). Either way it fails AA.
  test("on the white fields the light placeholder is about 5.16:1, and Grey Olive fails at about 3.49:1", () => {
    const light = paint([ON_LIGHT], WHITE).colour;
    const onLight = contrastRatio(light, WHITE);
    expect(onLight).toBeGreaterThanOrEqual(4.5);
    expect(onLight).toBeCloseTo(5.16, 1);
    const olive = contrastRatio(GREY_OLIVE, WHITE);
    expect(olive).toBeLessThan(4.5);
    expect(olive).toBeCloseTo(3.49, 2);
  });

  test.each(
    SURFACES.filter((r) => r.placeholder !== undefined).map(
      (row) => [label(row), row] as const,
    ),
  )(
    "%s: the declared placeholder is at least 4.5:1 on its field over both grounds",
    (_name, row) => {
      const declaredColour = declared(
        row.file,
        `${row.selector}::placeholder`,
        at(row),
      ).color;
      expect(declaredColour).toBeDefined();
      const placeholder = colourOf(declaredColour!);
      for (const g of [DARKEST, BRIGHTEST]) {
        const field = paint(stackOf(row), grey(g)).colour;
        const text = paint([placeholder], field).colour;
        expect(
          contrastRatio(text, field),
          `${declaredColour} over ${g}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    },
  );
});

describe("density (T5, AC-1)", () => {
  const spreadOf = (layers: Rgba[], route: Row["route"]) => {
    const [dark, bright] = GROUND[route];
    const a = paint(layers, grey(dark)).colour;
    const b = paint(layers, grey(bright)).colour;
    return Math.max(
      Math.abs(a.r - b.r),
      Math.abs(a.g - b.g),
      Math.abs(a.b - b.b),
    );
  };

  test.each(DARK_ROWS.map((row) => [label(row), row] as const))(
    "%s: total alpha at least 0.88 and at most 2 levels of spread across the grain",
    (_name, row) => {
      const layers = stackOf(row);
      expect(paint(layers, grey(0)).alpha).toBeGreaterThanOrEqual(0.88);
      expect(spreadOf(layers, row.route)).toBeLessThanOrEqual(2);
    },
  );

  test("the expected spreads: 1.3 for the surface, 1.2 for hover, 1.0 for the stale banner", () => {
    expect(spreadOf(layersOf(SURFACE), "app")).toBeCloseTo(1.3, 1);
    expect(spreadOf(layersOf("var(--glass-surface-hover)"), "app")).toBeCloseTo(
      1.2,
      1,
    );
    const banner = SURFACES.find((r) => r.selector === ".mm-stale-banner")!;
    expect(spreadOf(stackOf(banner), "app")).toBeCloseTo(1.0, 1);
    expect(paint(layersOf(SURFACE), grey(0)).alpha).toBeCloseTo(0.887, 3);
  });

  test("every opaque surface resolves to alpha 1", () => {
    for (const row of SURFACES.filter((r) =>
      ["var(--mox-white)", "var(--bg-base)", "var(--mox-onyx)"].includes(
        r.background ?? "",
      ),
    )) {
      expect(paint(stackOf(row), grey(0)).alpha, label(row)).toBe(1);
    }
  });

  test("mutation guard: the old --glass-fill-strong alone spreads 10.8 levels and fails", () => {
    const old = layersOf("var(--glass-fill-strong)");
    expect(spreadOf(old, "app")).toBeCloseTo(10.8, 1);
    expect(spreadOf(old, "app")).toBeGreaterThan(2);
    expect(paint(old, grey(0)).alpha).toBeLessThan(0.88);
  });
});

describe("no blur on a sheet's ancestor (T6, AC-1)", () => {
  // backdrop-filter, filter and transform make an element the containing
  // block of its fixed descendants; the printing sheet and the menu sheet are
  // fixed inside these, so none of them may set one (S2.5's sheet contract).
  const ANCESTORS = [
    ".mm-selector-row",
    ".mm-selector",
    ".mm-result-main",
    ".mm-result-grid",
    ".mm-result",
    ".mm-stage",
    ".mm-app",
    ".mm-nav",
  ];
  const TRAPS = new Set([
    "backdrop-filter",
    "-webkit-backdrop-filter",
    "filter",
    "transform",
  ]);

  /** Whether a selector's subject (its last compound) is `cls`, pseudo-elements aside. */
  const targets = (selector: string, cls: string) => {
    const compounds = selector.trim().split(/\s*[\s>+~]\s*(?![^(]*\))/);
    const subject = compounds.at(-1) ?? "";
    if (/::/.test(subject)) return false;
    const escaped = cls.replace(/[.[\]-]/g, "\\$&");
    return new RegExp(`${escaped}(?![\\w-])`).test(
      subject.replace(/\(.*\)/, ""),
    );
  };

  test("self-test: the subject matcher", () => {
    expect(targets(".mm-app > .mm-stage", ".mm-stage")).toBe(true);
    expect(targets(".mm-stage .mm-input", ".mm-stage")).toBe(false);
    expect(targets(".mm-app::before", ".mm-app")).toBe(false);
    expect(
      targets(".mm-selector-row:has([data-open])", ".mm-selector-row"),
    ).toBe(true);
    expect(targets(".mm-selector-button", ".mm-selector")).toBe(false);
    expect(targets(".mm-selector--printing", ".mm-selector")).toBe(false);
    expect(targets(".mm-selector-row .mm-selector", ".mm-selector")).toBe(true);
  });

  test("no rule on an ancestor of a fixed sheet sets backdrop-filter, filter or transform", () => {
    for (const file of Object.keys(FILES) as FileKey[]) {
      for (const rule of extractRules(CSS[file])) {
        for (const part of rule.selector.split(",")) {
          for (const cls of ANCESTORS) {
            if (!targets(part, cls)) continue;
            for (const { property } of rule.declarations) {
              expect(
                TRAPS.has(property),
                `${FILES[file]} ${part} { ${property} }`,
              ).toBe(false);
            }
          }
        }
      }
    }
  });
});

// S2.6 critique A11Y-2 and A11Y-3: a state indicator on the dense surface
// meets WCAG 1.4.11's 3:1 against what lies next to it, over both grounds.
describe("state indicators on the dense surface (critique A11Y-2, A11Y-3)", () => {
  const surfaceOver = (g: number) => paint(layersOf(SURFACE), grey(g)).colour;
  const appGrounds = () => GROUND.app;
  const pressedOver = (g: number) =>
    paint(layersOf("var(--bg-ruby-soft)"), surfaceOver(g)).colour;

  test("the phone field's focus state is a token outline at least 3:1 on the field", () => {
    const focus = declared("entry", ".mm-input:focus", [MOBILE]);
    expect(focus.outline).toBe("2px solid var(--mox-sapphire-bright)");
    const ring = colourOf("var(--mox-sapphire-bright)");
    for (const g of appGrounds()) {
      expect(
        contrastRatio(ring, surfaceOver(g)),
        `ground ${g}`,
      ).toBeGreaterThanOrEqual(3);
    }
  });

  test("the half-ruby border alone is under 3:1 on the field (why the outline)", () => {
    const border = parseColor("rgba(158, 0, 49, 0.5)")!;
    const [, bright] = appGrounds();
    const field = surfaceOver(bright);
    const drawn = paint([border], field).colour;
    expect(contrastRatio(drawn, field)).toBeLessThan(3);
  });

  test("the pressed finish toggle carries a ring at least 3:1 against its fill and the group, and a heavier weight", () => {
    const pressed = declared(
      "selection",
      '.mm-finish-toggle[aria-pressed="true"]',
      [MOBILE],
    );
    expect(pressed.background).toBe("var(--bg-ruby-soft)");
    expect(pressed["box-shadow"]).toBe(
      "inset 0 0 0 2px var(--mox-ruby-bright)",
    );
    expect(pressed["font-weight"]).toBe("var(--fw-semibold)");
    const ring = colourOf("var(--mox-ruby-bright)");
    for (const g of appGrounds()) {
      expect(
        contrastRatio(ring, pressedOver(g)),
        `fill, ground ${g}`,
      ).toBeGreaterThanOrEqual(3);
      expect(
        contrastRatio(ring, surfaceOver(g)),
        `group, ground ${g}`,
      ).toBeGreaterThanOrEqual(3);
      // The tint alone, the old cue, is far under 3:1.
      expect(contrastRatio(pressedOver(g), surfaceOver(g))).toBeLessThan(1.5);
    }
  });

  test("in forced colours the pressed toggle takes the system highlight pair", () => {
    const forced = declared(
      "selection",
      '.mm-finish-toggle[aria-pressed="true"]',
      ["@media (forced-colors: active)"],
    );
    expect(forced).toEqual({
      "forced-color-adjust": "none",
      background: "Highlight",
      color: "HighlightText",
    });
  });
});

// S2.6 critique S26-SPEC-2: AC-1 names five viewports; pixels were probed at
// 1280 x 800 and 390 x 844. That stands for the rest only while no width
// query other than MOBILE (the 960 px wrap, the 768 px landing stack aside,
// short landscape) redeclares a surface's background or blur.
describe("density is viewport-independent above MOBILE (critique S26-SPEC-2)", () => {
  test("no width query but MOBILE and the landing's 768 px stack sets a surface's background or blur", () => {
    const selectors = new Set(SURFACES.map((r) => r.selector));
    const PAINT = new Set([
      "background",
      "background-color",
      "backdrop-filter",
      "-webkit-backdrop-filter",
      "opacity",
    ]);
    const ALLOWED = new Set([MOBILE, "@media (max-width: 768px)"]);
    const stray: string[] = [];
    for (const file of Object.keys(FILES) as FileKey[]) {
      for (const rule of extractRules(CSS[file])) {
        const widthQueries = rule.atRules.filter((a) => /width/.test(a));
        if (widthQueries.every((a) => ALLOWED.has(a.replace(/\s+/g, " "))))
          continue;
        const parts = rule.selector.split(",").map((s) => s.trim());
        if (!parts.some((s) => selectors.has(s))) continue;
        for (const d of rule.declarations)
          if (PAINT.has(d.property))
            stray.push(
              `${FILES[file]} ${rule.atRules.join(" ")} ${rule.selector} { ${d.property} }`,
            );
      }
    }
    expect(stray).toEqual([]);
  });
});
