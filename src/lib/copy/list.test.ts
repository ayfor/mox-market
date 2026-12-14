// S6.1 T21 (AC-12; S6.1d17; C4.13): F6's ruled strings, verbatim, frozen,
// no em dash, no forbidden phrase; the cap in the text is LIST_CAP.
// S6.2 T12 (AC-8; S6.2d13, Deviation 3): the eight summary strings, and the
// summary wording lint: no "now", "save", "should" or "good deal", whole
// words, case-insensitive.
import { LIST_CAP } from "@/lib/list/consts";
import { findForbiddenPhrases } from "@/lib/recommendation/forbidden-phrases";
import { describe, expect, test } from "vitest";
import { LIST_COPY } from "./list";

describe("LIST_COPY (T21)", () => {
  test("the 26 ruled strings S6.1 and S6.2 use, under F6's keys", () => {
    expect(Object.isFrozen(LIST_COPY)).toBe(true);
    expect(LIST_COPY).toEqual({
      navTab: "List",
      add: "Add to list",
      added: "Added to your list.",
      updated: "Updated in your list.",
      viewLink: "View list",
      full: "Your list is full (100 cards). Remove one to add another.",
      heading: "Your list",
      empty: "Your list is empty. Check a card and add it here.",
      emptyCta: "Check a card",
      checkAnother: "Check another card",
      remove: "Remove {card}",
      removed: "Removed {card}.",
      undo: "Undo",
      stale: "Checked over a day ago. Prices may have moved.",
      checkAgain: "Check again",
      sessionOnly: "This list will not be saved after you close this tab.",
      dropped: "{n} saved cards could not be read and were removed.",
      fallbackRow: "Normal price used",
      summaryHeading: "List summary",
      counts: "{buy} Buy, {fair} Fair, {wait} Wait",
      totalsBelow: "Asking {asking} against {market} market, {pct}% below",
      totalsAbove: "Asking {asking} against {market} market, {pct}% above",
      totalsEqual: "Asking {asking}, equal to market",
      waitPremiumOne: "1 Wait card is {amount} over market",
      waitPremiumMany: "{n} Wait cards are {amount} over market",
      coverage: "{priced} of {total} cards priced",
    });
    expect(Object.keys(LIST_COPY)).toHaveLength(26);
  });

  test.each(Object.entries(LIST_COPY))(
    "%s: no em dash, no forbidden phrase",
    (_key, text) => {
      expect(text).not.toContain("—");
      expect(findForbiddenPhrases(text)).toEqual([]);
    },
  );

  test("the cap message names LIST_CAP", () => {
    expect(LIST_COPY.full).toContain(`(${String(LIST_CAP)} cards)`);
  });
});

/** S6.2 T12: the summary wording lint (AC-8, Deviation 3). */
const SUMMARY_WORDING = [
  /\bnow\b/i,
  /\bsave\b/i,
  /\bshould\b/i,
  /\bgood deals?\b/i,
];
const wordingHits = (text: string) =>
  SUMMARY_WORDING.filter((pattern) => pattern.test(text)).map(String);

describe("the summary wording lint (T12, AC-8)", () => {
  test.each(Object.entries(LIST_COPY))(
    "%s holds no now, save, should or good deal",
    (_key, text) => {
      expect(wordingHits(text)).toEqual([]);
    },
  );

  test.each([
    "Buy 6 now, wait on 2 \u2014 save ~$26",
    "5 of 8 good deals",
    "You should skip the Wait cards",
  ])("the lint bites on C4's rejected wording: %s", (text) => {
    expect(wordingHits(text).length).toBeGreaterThan(0);
  });

  test("whole words only: the ruled saved and a word like known pass", () => {
    expect(wordingHits(LIST_COPY.sessionOnly)).toEqual([]);
    expect(wordingHits(LIST_COPY.dropped)).toEqual([]);
    expect(wordingHits("known")).toEqual([]);
  });
});
