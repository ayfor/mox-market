// S5.2 T1 (AC-2; S5.2d5, Deviation 9): the stored reason is plain text,
// trimmed, markup and control characters stripped, capped at 200 code points
// after stripping, and null when nothing is left.
import { describe, expect, test } from "vitest";
import {
  REASON_MAX_CHARS,
  REASON_RAW_MAX,
  sanitizeReason,
} from "./sanitize-reason";

describe("sanitizeReason (T1, AC-2)", () => {
  test.each([
    ["AC-2's pinned fixture", "<b>x</b><script>alert(1)</script>", "x"],
    ["edge whitespace", "  plain reason  ", "plain reason"],
    ["C0, DEL and C1", "a\u0000b\u0007c\u001Fd\u007Fe\u0085f", "abcdef"],
    ["a newline and a tab", "a\nb\tc", "abc"],
    ["a style element", "<style>p{}</style>ok", "ok"],
    [
      "an upper-case script with attributes",
      '<SCRIPT type="x">bad</SCRIPT >ok',
      "ok",
    ],
    ["an unclosed script", "ok<script>alert(1)", "ok"],
    ["a comment", "<!-- c -->ok", "ok"],
    ["a bare < and >", "5 < 6 and 7 > 3", "5 < 6 and 7 > 3"],
    ["entities, not decoded", "&lt;b&gt;", "&lt;b&gt;"],
  ])("%s", (_name, raw, expected) => {
    expect(sanitizeReason(raw)).toBe(expected);
  });

  // PR #34 review (S52-ABUSE-1, S52-SPEC-1): a split or nested tag must not
  // be put back together by a single pass.
  test.each([
    [
      "a script split by an inner tag",
      "<<b>script>alert(1)<</b>/script>",
      null,
    ],
    ["an img split by an inner tag", "<<b>img src=x onerror=alert(1)>", null],
    ["a tag split by a comment", "<<!-- -->b>bold<</b>/b>", "bold"],
    ["three-deep nesting", "<<<b>b>b>ok", "ok"],
    ["a < inside an attribute", '<img alt="<" onerror=x>ok', "ok"],
  ])("%s leaves no tag", (_name, raw, expected) => {
    const out = sanitizeReason(raw);
    expect(out).toBe(expected);
    expect(out ?? "").not.toMatch(/<[a-zA-Z/!][^>]*>/);
  });

  test("nesting past the pass cap still leaves no tag", () => {
    const out = sanitizeReason("<".repeat(40) + "b>".repeat(40) + "ok");
    expect(out ?? "").not.toMatch(/<[a-zA-Z/!][^>]*>/);
    expect(out?.endsWith("ok")).toBe(true);
  });

  // S52-ABUSE-3: an unclosed '<' plus a letter is text, not a tag to the end.
  test.each([
    ["price <bad deal", "price <bad deal"],
    ["a<b", "a<b"],
    ["<USD 5 would be fair", "<USD 5 would be fair"],
  ])("%j keeps its text", (raw, expected) => {
    expect(sanitizeReason(raw)).toBe(expected);
  });

  test("nested input of 10,000 characters returns within 50 ms", () => {
    for (const raw of [
      "<".repeat(5_000) + "b>".repeat(2_500),
      "<<b>".repeat(2_500),
      "<<b>script>".repeat(1_000),
    ]) {
      const started = performance.now();
      const out = sanitizeReason(raw);
      expect(performance.now() - started).toBeLessThan(50);
      expect(out ?? "").not.toMatch(/<[a-zA-Z/!][^>]*>/);
    }
  });

  test("the cap is 200, applied after stripping, in code points", () => {
    expect(REASON_MAX_CHARS).toBe(200);
    expect(sanitizeReason("a".repeat(250))).toBe("a".repeat(200));
    expect(sanitizeReason("<b>" + "a".repeat(200) + "</b>")).toBe(
      "a".repeat(200),
    );
    const emoji = sanitizeReason("😀".repeat(201));
    expect(emoji).toBe("😀".repeat(200));
    expect(Array.from(emoji ?? "")).toHaveLength(200);
    expect(emoji).toHaveLength(400);
  });

  test.each([[""], ["   "], ["<b></b>"], [undefined], [42]])(
    "%j is null",
    (raw) => {
      expect(sanitizeReason(raw)).toBeNull();
    },
  );

  test("a 1,000,000-character input returns within 50 ms and at most 200 code points", () => {
    expect(REASON_RAW_MAX).toBe(10_000);
    for (const raw of [
      "a".repeat(1_000_000),
      "<script>".repeat(125_000),
      "<a".repeat(500_000),
      "<!--".repeat(250_000),
    ]) {
      const started = performance.now();
      const out = sanitizeReason(raw);
      expect(performance.now() - started).toBeLessThan(50);
      expect(Array.from(out ?? "").length).toBeLessThanOrEqual(200);
    }
  });

  // PR #34 security review, finding 5: format characters that make the
  // column read differently from what it holds are removed; ZWJ, ZWNJ, LRM
  // and RLM stay, so emoji sequences and scripts that need them are intact.
  test.each([
    ["a bidi override (U+202E)", "price \u202Eevil\u202C ok", "price evil ok"],
    [
      "every embedding and override U+202A to U+202E",
      "a\u202Ab\u202Bc\u202Cd\u202De\u202Ef",
      "abcdef",
    ],
    ["the isolates U+2066 to U+2069", "a\u2066b\u2067c\u2068d\u2069e", "abcde"],
    ["a BOM (U+FEFF), inside the text too", "\uFEFFtoo\uFEFF high", "too high"],
    ["line and paragraph separators", "a\u2028b\u2029c", "abc"],
  ])("%s is removed", (_n, raw, expected) => {
    expect(sanitizeReason(raw)).toBe(expected);
  });

  test.each([
    ["a ZWJ emoji sequence", "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}"],
    ["Persian with ZWNJ", "\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645"],
    ["Hindi with a conjunct", "\u0915\u094D\u200D\u0937"],
    ["Hebrew with an RLM", "\u05E9\u05DC\u05D5\u05DD\u200F 5"],
    ["Japanese", "\u9AD8\u3059\u304E\u308B"],
  ])("%s is kept intact", (_n, raw) => {
    expect(sanitizeReason(raw)).toBe(raw);
  });

  test("the 200 cap counts after the format characters go", () => {
    const raw = "\u202E".repeat(50) + "a".repeat(200);
    expect(sanitizeReason(raw)).toBe("a".repeat(200));
  });
});
