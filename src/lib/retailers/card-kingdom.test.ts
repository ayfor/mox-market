// S13.1 T4 (AC-1, AC-3), T5 (AC-3): Card Kingdom's builder.
import { describe, expect, test } from "vitest";
import {
  CARD_KINGDOM_HOST,
  cardKingdomLink,
  parseCardKingdomPartner,
} from "./card-kingdom";
import type { RetailerCard, RetailerFinish } from "./types";

const card = (over: Partial<RetailerCard> = {}): RetailerCard => ({
  name: "Esper Sentinel",
  set: "mh2",
  collectorNumber: "12",
  finish: "normal",
  ...over,
});
const PLAIN =
  "https://www.cardkingdom.com/catalog/search?search=header&filter%5Bname%5D=Esper+Sentinel";

describe("links (T4)", () => {
  test("plain: the name search, with no partner parameter", () => {
    expect(cardKingdomLink(card(), null)).toEqual({
      retailer: "cardkingdom",
      name: "Card Kingdom",
      href: PLAIN,
      affiliate: false,
    });
  });

  test("affiliate: the same search plus partner", () => {
    const link = cardKingdomLink(card(), "moxmarket")!;
    expect(link.affiliate).toBe(true);
    expect(link.href).toBe(`${PLAIN}&partner=moxmarket`);
    const url = new URL(link.href);
    expect(url.hostname).toBe(CARD_KINGDOM_HOST);
    expect([...url.searchParams.keys()]).toEqual([
      "search",
      "filter[name]",
      "partner",
    ]);
  });

  test.each<RetailerFinish>(["normal", "foil", "etched"])(
    "%s: the search is by name, the same for every finish",
    (finish) => {
      expect(cardKingdomLink(card({ finish }), null)?.href).toBe(PLAIN);
      expect(cardKingdomLink(card({ finish }), "moxmarket")?.href).toBe(
        `${PLAIN}&partner=moxmarket`,
      );
    },
  );

  test("a double-faced card searches by its front face", () => {
    const link = cardKingdomLink(
      card({ name: "Delver of Secrets // Insectile Aberration" }),
      null,
    )!;
    expect(new URL(link.href).searchParams.get("filter[name]")).toBe(
      "Delver of Secrets",
    );
  });

  test("no usable name gives no link", () => {
    expect(cardKingdomLink(card({ name: "" }), "moxmarket")).toBe(null);
    expect(cardKingdomLink(card({ name: " \t " }), null)).toBe(null);
  });
});

describe("partner parsing (T5)", () => {
  test.each(["moxmarket", "Mox-Market_2", "a", "x".repeat(64)])(
    "%j is kept",
    (raw) => {
      expect(parseCardKingdomPartner(raw)).toBe(raw);
    },
  );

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
    "-leading",
    "has space",
    "a&partner_args=x",
    "a=b",
    "<NAME>",
    "a/b",
    "x".repeat(65),
  ])("%j reads as unset and gives the plain link", (raw) => {
    expect(parseCardKingdomPartner(raw)).toBe(null);
    const link = cardKingdomLink(card(), raw ?? null)!;
    expect(link.affiliate).toBe(false);
    expect(link.href).toBe(PLAIN);
    expect(link.href).not.toContain("partner");
  });
});
