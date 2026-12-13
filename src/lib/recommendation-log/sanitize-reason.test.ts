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
});
