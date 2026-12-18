// S2.14 T1 (AC-3; S2.14d7): the 404 page's two proposed strings, frozen,
// verbatim, with no em dash and no forbidden phrase.
import { findForbiddenPhrases } from "@/lib/recommendation/forbidden-phrases";
import { describe, expect, test } from "vitest";
import { NOT_FOUND_COPY } from "./not-found";

describe("NOT_FOUND_COPY (S2.14 T1)", () => {
  test("two proposed strings, frozen", () => {
    expect(Object.isFrozen(NOT_FOUND_COPY)).toBe(true);
    expect(NOT_FOUND_COPY).toEqual({
      heading: "Page not found",
      line: "There is no page at this address.",
    });
    expect(Object.keys(NOT_FOUND_COPY)).toHaveLength(2);
  });

  test.each(Object.entries(NOT_FOUND_COPY))(
    "%s has no em dash and no forbidden phrase",
    (_key, value) => {
      expect(value).not.toContain("—");
      expect(findForbiddenPhrases(value)).toEqual([]);
    },
  );
});
