// S13.1 T4 (AC-1, AC-3), T5 (AC-3): Card Kingdom's builder.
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
const PLAIN =
  "https://www.cardkingdom.com/catalog/search?search=header&filter%5Bname%5D=Esper+Sentinel";

describe("links (T4)", () => {
  test("plain: the name search, with no partner parameter", () => {
    expect(ckLink(card(), null)).toEqual({
      retailer: "ck",
      name: "Card Kingdom",
      href: PLAIN,
      affiliate: false,
    });
  });

  test("affiliate: the same search plus partner", () => {
    const link = ckLink(card(), "moxmarket")!;
    expect(link.affiliate).toBe(true);
    expect(link.href).toBe(`${PLAIN}&partner=moxmarket`);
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
      expect(ckLink(card({ finish }), null)?.href).toBe(PLAIN);
      expect(ckLink(card({ finish }), "moxmarket")?.href).toBe(
        `${PLAIN}&partner=moxmarket`,
      );
    },
  );

  test("a double-faced card searches by its front face", () => {
    const link = ckLink(
      card({ name: "Delver of Secrets // Insectile Aberration" }),
      null,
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
  ])("%j reads as unset and gives the plain link", (raw) => {
    expect(parseCkPartner(raw)).toBe(null);
    const link = ckLink(card(), raw ?? null)!;
    expect(link.affiliate).toBe(false);
    expect(link.href).toBe(PLAIN);
    expect(link.href).not.toContain("partner");
  });
});
