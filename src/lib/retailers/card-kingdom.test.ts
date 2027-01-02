// S13.1 T4 (AC-1, AC-3), T5 (AC-3): Card Kingdom's builder. The retailer is
// held (Josh's ruling mox-pr57-card-kingdom = tcg-only, 2027-01-02): no page
// calls this builder (links.test.ts proves the hold). These tests keep it
// correct for the day it is enabled.
import { describe, expect, test } from "vitest";
import { CK_HOST, ckLink, parseCkPartner } from "./card-kingdom";
import type { RetailerCard, RetailerFinish } from "./types";

const card = (over: Partial<RetailerCard> = {}): RetailerCard => ({
  name: "Esper Sentinel",
  set: "mh2",
  collectorNumber: "12",
  finish: "normal",
  ...over,
});
const SEARCH =
  "https://www.cardkingdom.com/catalog/search?search=header&filter%5Bname%5D=Esper+Sentinel";

describe("links (T4)", () => {
  // Ruling mox-pr57-unset-rule = omit.
  test.each<RetailerFinish>(["normal", "foil", "etched"])(
    "%s: with no partner name there is no link",
    (finish) => {
      expect(ckLink(card({ finish }), null)).toBe(null);
    },
  );

  test("affiliate: the name search plus partner", () => {
    const link = ckLink(card(), "moxmarket")!;
    expect(link).toEqual({
      retailer: "ck",
      name: "Card Kingdom",
      href: `${SEARCH}&partner=moxmarket`,
    });
    const url = new URL(link.href);
    expect(url.hostname).toBe(CK_HOST);
    expect([...url.searchParams.keys()]).toEqual([
      "search",
      "filter[name]",
      "partner",
    ]);
  });

  test.each<RetailerFinish>(["normal", "foil", "etched"])(
    "%s: the search is by name, the same for every finish",
    (finish) => {
      expect(ckLink(card({ finish }), "moxmarket")?.href).toBe(
        `${SEARCH}&partner=moxmarket`,
      );
    },
  );

  test("a double-faced card searches by its front face", () => {
    const link = ckLink(
      card({ name: "Delver of Secrets // Insectile Aberration" }),
      "moxmarket",
    )!;
    expect(new URL(link.href).searchParams.get("filter[name]")).toBe(
      "Delver of Secrets",
    );
  });

  test("no usable name gives no link", () => {
    expect(ckLink(card({ name: "" }), "moxmarket")).toBe(null);
    expect(ckLink(card({ name: " \t " }), null)).toBe(null);
  });
});

describe("partner parsing (T5)", () => {
  test.each([
    "moxmarket",
    "Mox-Market_2",
    "a",
    "m".repeat(64),
    // Real-looking names that only contain a placeholder word are kept.
    "partnership-mox",
    "testament",
    "xenagos",
  ])("%j is kept", (raw) => {
    expect(parseCkPartner(raw)).toBe(raw);
  });

  test.each([
    undefined,
    "",
    " ",
    " moxmarket",
    "moxmarket\n",
    "NAME",
    "name",
    "replace-me",
    "Replace-Me",
    "changeme",
    "your-partner-name",
    "placeholder",
    "example",
    "TODO",
    "test",
    "null",
    "undefined",
    // Critique M1: case, "_" and "-" are folded before the lookup.
    "CHANGE_ME",
    "Change-Me",
    "PARTNER_NAME",
    "partner-name",
    "YOUR_PARTNER",
    "your-name",
    "Your_Partner_Name",
    "REPLACE",
    "replace_me",
    "xxxx",
    "XXXXXXXX",
    "x-x-x",
    "affiliate",
    "insert-here",
    "INSERT_HERE",
    "place-holder",
    "-leading",
    "has space",
    "a&partner_args=x",
    "a=b",
    "<NAME>",
    "a/b",
    "x".repeat(65),
  ])("%j reads as unset and gives no link", (raw) => {
    expect(parseCkPartner(raw)).toBe(null);
    expect(ckLink(card(), raw ?? null)).toBe(null);
  });
});
