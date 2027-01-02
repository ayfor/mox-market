// S2.13 T1, T2 and T12 (AC-3, AC-4; S2.13d1 to S2.13d4): the glass blur
// reaches Chromium. Lightning CSS (Turbopack's minifier) treats
// backdrop-filter and -webkit-backdrop-filter as one property, so when a rule
// declares the unprefixed form first, the later -webkit- line overrides it
// and the built rule keeps only -webkit-backdrop-filter, which Chrome ignores
// (measured on chrome-headless-shell 159 only: backdrop-filter computes none
// and webkitBackdropFilter is undefined). The fix is declaration order; the
// authority is the built CSS.
//
// The build check reads every .css file under .next/static from the last
// `npm run build`. CI builds before it tests (tests/contract/ci-workflow
// pins the order), so a missing build fails there; locally it is skipped.
// GLASS_BLUR_CSS_DIR points the check at another directory of built CSS
// (used once, for the red run against main's saved build, S2.13 T1).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { GLASS_BLUR_ORDER_COMMENT } from "../../tests/helpers/glass-blur-comment";
import { extractRules } from "../../tests/helpers/site-footer-css";

const ROOT = path.resolve(__dirname, "..", "..");
const BUILD_DIR =
  process.env.GLASS_BLUR_CSS_DIR ?? path.join(ROOT, ".next", "static");
const ciValue = process.env.CI;
const IN_CI =
  (ciValue !== undefined && ciValue !== "" && ciValue !== "false") ||
  Boolean(process.env.GITHUB_ACTIONS);

const PREFIXED = "-webkit-backdrop-filter";
const UNPREFIXED = "backdrop-filter";
const BLUR = "blur(var(--glass-blur))";
const MOBILE = "@media(max-width:767px)";

/** The 12 rules that declare the glass blur in source (the plan's scope table). */
const SCOPE: { row: string; selector: string; media: string; value: string }[] =
  [
    { row: "R1", selector: ".mm-rec-panel", media: "", value: BLUR },
    { row: "R2", selector: ".mm-stale-banner", media: "", value: BLUR },
    { row: "R3", selector: ".mm-price-graph", media: "", value: BLUR },
    { row: "R4", selector: ".mm-result-message", media: "", value: BLUR },
    { row: "R5", selector: ".mm-currency-button", media: "", value: BLUR },
    {
      row: "R6",
      selector: ".landing-panel-left:after",
      media: "",
      value: BLUR,
    },
    { row: "R7", selector: ".mm-selector-button", media: "", value: BLUR },
    { row: "R8", selector: ".mm-finish-toggles", media: MOBILE, value: BLUR },
    { row: "R9", selector: ".mm-form-panel", media: "", value: BLUR },
    { row: "R10", selector: ".mm-form-panel", media: MOBILE, value: "none" },
    { row: "R11", selector: ".mm-input", media: MOBILE, value: BLUR },
    { row: "R12", selector: ".mm-price-dock", media: MOBILE, value: BLUR },
  ];

const normSelector = (s: string) => s.replace(/\s+/g, "").replace(/::/g, ":");
const normMedia = (s: string) => s.replace(/\s+/g, "");
const normValue = (s: string) => s.replace(/\s+/g, "");

type Block = {
  file: string;
  selector: string;
  media: string;
  declarations: { property: string; value: string }[];
};

/**
 * Every declaration block in minified or plain CSS, with its selector and the
 * innermost enclosing @media prelude. A small scanner, no parser dependency
 * (S2.13d4): it tracks a stack of block preludes and reads a block's
 * declarations when the block closes with no nested block inside it.
 */
function readBlocks(css: string, file: string): Block[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const blocks: Block[] = [];
  const stack: { prelude: string; body: string; nested: boolean }[] = [];
  let text = "";
  let quote: string | null = null;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      text += ch;
      if (ch === "\\") text += src[++i] ?? "";
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      text += ch;
    } else if (ch === "{") {
      if (stack.length) stack[stack.length - 1].nested = true;
      // A prelude follows the last top-level ";" or "}" in the text so far.
      const prelude = text.slice(text.lastIndexOf(";") + 1).trim();
      stack.push({ prelude, body: "", nested: false });
      text = "";
    } else if (ch === "}") {
      const top = stack.pop();
      if (!top) throw new Error(`${file}: unbalanced "}" at ${i}`);
      if (!top.nested && !top.prelude.startsWith("@")) {
        const media = [...stack]
          .reverse()
          .find((s) => s.prelude.startsWith("@media"));
        blocks.push({
          file,
          selector: normSelector(top.prelude),
          media: media ? normMedia(media.prelude) : "",
          declarations: splitDeclarations(text),
        });
      }
      text = "";
    } else {
      text += ch;
    }
  }
  if (stack.length) throw new Error(`${file}: unclosed block`);
  return blocks;
}

function splitDeclarations(body: string) {
  const out: { property: string; value: string }[] = [];
  let depth = 0;
  let start = 0;
  const push = (chunk: string) => {
    const colon = chunk.indexOf(":");
    if (colon === -1) return;
    out.push({
      property: chunk.slice(0, colon).trim().toLowerCase(),
      value: normValue(chunk.slice(colon + 1).replace(/!important\s*$/i, "")),
    });
  };
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (ch === ";" && depth === 0) {
      push(body.slice(start, i));
      start = i + 1;
    }
  }
  push(body.slice(start));
  return out;
}

function cssFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...cssFiles(full));
    else if (name.endsWith(".css")) out.push(full);
  }
  return out;
}

/** One row per block that declares either form: what it declares, in order. */
function blurBlocks(blocks: Block[]) {
  return blocks
    .map((b) => ({
      ...b,
      blur: b.declarations.filter(
        (d) => d.property === PREFIXED || d.property === UNPREFIXED,
      ),
    }))
    .filter((b) => b.blur.length > 0);
}

/** Problems with one block's pair: each form once, with the same value. */
function pairProblems(
  where: string,
  blur: { property: string; value: string }[],
  requirePrefixedFirst: boolean,
): string[] {
  const prefixed = blur.filter((d) => d.property === PREFIXED);
  const unprefixed = blur.filter((d) => d.property === UNPREFIXED);
  const problems: string[] = [];
  if (prefixed.length !== 1 || unprefixed.length !== 1) {
    problems.push(
      `${where}: ${prefixed.length} ${PREFIXED} and ${unprefixed.length} ${UNPREFIXED}`,
    );
    return problems;
  }
  if (prefixed[0].value !== unprefixed[0].value) {
    problems.push(
      `${where}: ${PREFIXED} ${prefixed[0].value} but ${UNPREFIXED} ${unprefixed[0].value}`,
    );
  }
  if (requirePrefixedFirst && blur[0].property !== PREFIXED) {
    problems.push(`${where}: ${UNPREFIXED} comes before ${PREFIXED}`);
  }
  return problems;
}

const built = existsSync(BUILD_DIR) ? cssFiles(BUILD_DIR) : [];
const haveBuild = built.length > 0;
if (!haveBuild && !IN_CI) {
  console.info(
    `glass-blur-build: no built CSS under ${BUILD_DIR}; run \`npm run build\` to check the build output (S2.13d3).`,
  );
}

describe("S2.13: the built CSS keeps both backdrop-filter forms", () => {
  test.runIf(IN_CI && !haveBuild)("a build exists in CI", () => {
    expect.fail(
      `no built CSS under ${BUILD_DIR}: CI must run \`npm run build\` before \`npm test\``,
    );
  });

  describe.runIf(haveBuild)("built output", () => {
    const blocks = blurBlocks(
      built.flatMap((f) =>
        readBlocks(readFileSync(f, "utf8"), path.relative(BUILD_DIR, f)),
      ),
    );

    test("every block that declares one form declares the other, with the same value (AC-3, AC-4)", () => {
      const problems = blocks.flatMap((b) =>
        pairProblems(
          `${b.file} ${b.media} ${b.selector}`.replace(/\s+/g, " "),
          b.blur,
          false,
        ),
      );
      expect(problems).toEqual([]);
    });

    test("all 12 glass rules ship both forms (AC-2, AC-4, T12)", () => {
      const missing = SCOPE.filter(
        (row) =>
          !blocks.some(
            (b) =>
              b.selector === row.selector &&
              b.media === row.media &&
              b.blur.some(
                (d) => d.property === UNPREFIXED && d.value === row.value,
              ) &&
              b.blur.some(
                (d) => d.property === PREFIXED && d.value === row.value,
              ),
          ),
      ).map((row) => `${row.row} ${row.media} ${row.selector} ${row.value}`);
      expect(missing).toEqual([]);
    });
  });
});

describe("S2.13: the source declares -webkit- first (S2.13d1)", () => {
  const srcCss = cssFiles(path.join(ROOT, "src"));
  const rules = srcCss.flatMap((f) =>
    extractRules(readFileSync(f, "utf8")).map((r) => ({
      ...r,
      file: path.relative(ROOT, f),
    })),
  );
  const blurRules = rules
    .map((r) => ({
      ...r,
      blur: r.declarations
        .filter((d) => d.property === PREFIXED || d.property === UNPREFIXED)
        .map((d) => ({ ...d, value: normValue(d.value) })),
    }))
    .filter((r) => r.blur.length > 0);

  test("each rule pairs the forms, -webkit- first, same value", () => {
    const problems = blurRules.flatMap((r) =>
      pairProblems(
        `${r.file} ${r.atRules.join(" ")} ${r.selector}`.replace(/\s+/g, " "),
        r.blur,
        true,
      ),
    );
    expect(problems).toEqual([]);
  });

  // S213-CP-3 and S213-SR-1: the comment states the mechanism that holds for
  // this order (both forms ship, given Safari 16.4 in Next's targets), once
  // per file that declares the pair.
  test("each file with the pair carries the S2.13d1 comment once, in the shared wording", () => {
    const files = [...new Set(blurRules.map((r) => r.file))].sort();
    const problems = files.flatMap((file) => {
      const text = readFileSync(path.join(ROOT, file), "utf8");
      const comments = text.match(/\/\*[^]*?\*\//g) ?? [];
      const s213 = comments.filter((c) => c.includes("(S2.13d1)"));
      if (s213.length !== 1)
        return [`${file}: ${s213.length} S2.13d1 comments`];
      return s213[0] === GLASS_BLUR_ORDER_COMMENT
        ? []
        : [`${file}: ${s213[0]}`];
    });
    expect(files).toHaveLength(6);
    expect(problems).toEqual([]);
  });

  test("the rules that declare the blur are exactly the plan's 12", () => {
    const found = blurRules
      .map(
        (r) =>
          `${normMedia(r.atRules.join(""))} ${normSelector(r.selector)} ${r.blur[0].value}`,
      )
      .sort();
    const expected = SCOPE.map(
      (row) => `${row.media} ${row.selector} ${row.value}`,
    ).sort();
    expect(found).toEqual(expected);
  });
});
