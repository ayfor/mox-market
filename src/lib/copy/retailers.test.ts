// S13.1 T12 (AC-7, AC-10): the retailer copy. The disclosure sentence is the
// first sentence of the spec's affiliate blockquote, verbatim; nothing here
// makes a forbidden claim or contradicts the disclosure.
import { describe, expect, test } from "vitest";
import {
  AFFILIATE_HEADING,
  findForbiddenClaims,
  findForbiddenReasonWords,
  readSpec,
  readSpecBlockquotes,
} from "../../../tests/helpers/attribution-spec";
import { SITE_FOOTER_LINES } from "./legal";
import { DISCLOSURES_PATH, RETAILER_COPY } from "./retailers";

const strings = Object.values(RETAILER_COPY);

describe("retailer copy (T12)", () => {
  test("the disclosure is the spec's affiliate line up to its first sentence", () => {
    const [quote] = readSpecBlockquotes(readSpec(), AFFILIATE_HEADING);
    expect(quote.startsWith(`${RETAILER_COPY.disclosure} `)).toBe(true);
    expect(
      quote.startsWith(
        `${RETAILER_COPY.disclosure} ${RETAILER_COPY.programsIntro}`,
      ),
    ).toBe(true);
  });

  test("the marker is the spec's", () => {
    expect(readSpec()).toContain(`"${RETAILER_COPY.paidMarker}" markers`);
  });

  test("no string makes a forbidden claim or holds a forbidden phrase", () => {
    for (const s of strings) {
      expect(findForbiddenClaims(s), s).toEqual([]);
      expect(findForbiddenReasonWords(s), s).toEqual([]);
    }
  });

  test('no link wording uses "Buy", a recommendation word (S13.1d5)', () => {
    for (const s of [
      RETAILER_COPY.heading,
      RETAILER_COPY.linkName,
      RETAILER_COPY.paidMarker,
      RETAILER_COPY.disclosuresLink,
    ]) {
      expect(s).not.toMatch(/\b(buy|fair|wait|deal|now|best|cheap)\b/i);
    }
  });

  test("the locked footer lines are not repeated or altered here", () => {
    for (const line of SITE_FOOTER_LINES) {
      for (const s of strings) expect(s).not.toBe(line);
    }
    expect(SITE_FOOTER_LINES).toHaveLength(3);
  });

  // Josh's ruling mox-pr57-copy = approve-fix, 2027-01-02: his wording.
  test("the independence statement is Josh's ruled string, byte for byte", () => {
    expect(RETAILER_COPY.independence).toBe(
      "Recommendations are computed from price data before any retailer link is attached. Retailer links do not change with the recommendation.",
    );
  });

  // Ruling mox-pr57-unset-rule = omit: the site never shows a plain retailer
  // link, so no string may say it does.
  test("no string says the site has plain links", () => {
    for (const s of strings) expect(s, s).not.toMatch(/plain links?/i);
    expect(Object.keys(RETAILER_COPY).sort()).toEqual([
      "disclosure",
      "disclosuresLink",
      "heading",
      "home",
      "independence",
      "linkName",
      "pageHeading",
      "paidMarker",
      "programsIntro",
    ]);
  });

  test("the disclosures path", () => {
    expect(DISCLOSURES_PATH).toBe("/disclosures");
  });
});
