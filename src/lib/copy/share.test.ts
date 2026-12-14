// S7.1 T1 (AC-9; S7.1d9): F7's six ruled strings, verbatim from the design's
// "Copy (ruled)" table (Josh, 2026-12-13, "wording approved"). Frozen, no em
// dash, no forbidden phrase, and plain literals so client components may
// import the module.
import { findForbiddenPhrases } from "@/lib/recommendation/forbidden-phrases";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { SHARE_COPY } from "./share";

describe("SHARE_COPY (S7.1 T1)", () => {
  test("holds exactly F7's six ruled strings", () => {
    expect(SHARE_COPY).toEqual({
      button: "Share",
      copied: "Link copied.",
      manualLabel: "Copy this link",
      ogTitle: "{card} at {price} | Mox Market",
      ogTitleGeneric: "Price check | Mox Market",
      ogDescription:
        "A price check on Mox Market. Prices update daily, so the result may have changed.",
    });
  });

  test("is frozen", () => {
    expect(Object.isFrozen(SHARE_COPY)).toBe(true);
  });

  test("no value holds an em dash or a forbidden phrase (C4.13)", () => {
    for (const [key, text] of Object.entries(SHARE_COPY)) {
      expect(text, key).not.toContain("—");
      expect(findForbiddenPhrases(text), key).toEqual([]);
    }
  });

  test("ogTitle has exactly the {card} and {price} placeholders", () => {
    expect(SHARE_COPY.ogTitle.match(/\{\w+\}/g)).toEqual(["{card}", "{price}"]);
  });

  test("the module imports nothing, so client components may use it", () => {
    const source = readFileSync(path.join(__dirname, "share.ts"), "utf8");
    expect(source).not.toMatch(/^import /m);
  });
});
