// S13.1 T1 (AC-1, AC-3), T2 (AC-1, AC-2), T3 (AC-3): TCGplayer's builder.
// The unset rule is "omit" (Josh's ruling mox-pr57-unset-rule, 2027-01-02).
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { isAllowedUrl } from "./allowlist";
import {
  parseTcgplayerLinkBase,
  TCGPLAYER_HOST,
  TCGPLAYER_TRACKING_HOSTS,
  tcgplayerDestination,
  tcgplayerLink,
} from "./tcgplayer";
import type { RetailerCard, RetailerFinish } from "./types";

const BASE = "https://tcgplayer.pxf.io/c/1234567/7654321/21018";
const card = (over: Partial<RetailerCard> = {}): RetailerCard => ({
  name: "Esper Sentinel",
  set: "mh2",
  collectorNumber: "12",
  finish: "normal",
  tcgplayerId: 240035,
  tcgplayerEtchedId: null,
  ...over,
});
const SEARCH =
  "https://www.tcgplayer.com/search/magic/product?productLineName=magic&q=Esper+Sentinel&view=grid";

describe("destination (T1)", () => {
  test.each<RetailerFinish>(["normal", "foil"])(
    "%s uses the product id",
    (finish) => {
      expect(tcgplayerDestination(card({ finish }))).toBe(
        "https://www.tcgplayer.com/product/240035",
      );
    },
  );

  test("etched uses the etched product id", () => {
    expect(
      tcgplayerDestination(
        card({ finish: "etched", tcgplayerEtchedId: 227001 }),
      ),
    ).toBe("https://www.tcgplayer.com/product/227001");
  });

  test("etched with no etched id searches by name, never the other finish's product", () => {
    expect(tcgplayerDestination(card({ finish: "etched" }))).toBe(SEARCH);
  });

  // Ruling mox-pr57-unset-rule = omit: no identifier, no link, whatever the
  // card. The destination is never rendered on its own.
  test.each<RetailerFinish>(["normal", "foil", "etched"])(
    "%s: with no link base there is no link",
    (finish) => {
      expect(
        tcgplayerLink(card({ finish, tcgplayerEtchedId: 227001 }), null),
      ).toBe(null);
      expect(tcgplayerLink(card({ finish, tcgplayerId: null }), null)).toBe(
        null,
      );
    },
  );

  test.each([undefined, null, 0, -1, 1.5, Number.NaN, 2 ** 60])(
    "product id %s falls back to the search",
    (tcgplayerId) => {
      expect(tcgplayerDestination(card({ tcgplayerId }))).toBe(SEARCH);
    },
  );

  test("no id and no usable name gives no link, configured or not", () => {
    const nameless = card({ tcgplayerId: null, name: "  " });
    expect(tcgplayerDestination(nameless)).toBe(null);
    expect(tcgplayerLink(nameless, null)).toBe(null);
    expect(tcgplayerLink(nameless, BASE)).toBe(null);
  });

  test("a product link does not need a name", () => {
    expect(tcgplayerDestination(card({ name: "" }))).toBe(
      "https://www.tcgplayer.com/product/240035",
    );
    expect(tcgplayerLink(card({ name: "" }), BASE)).not.toBe(null);
  });
});

describe("affiliate link (T2)", () => {
  test.each(TCGPLAYER_TRACKING_HOSTS)(
    "on %s, u holds the destination",
    (host) => {
      const base = `https://${host}/c/1234567/7654321/21018`;
      const link = tcgplayerLink(card(), base);
      expect(link).toEqual({
        retailer: "tcgplayer",
        name: "TCGplayer",
        href: `${base}?u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F240035`,
      });
      const url = new URL(link!.href);
      expect(url.hostname).toBe(host);
      expect(url.pathname).toBe("/c/1234567/7654321/21018");
      expect([...url.searchParams.keys()]).toEqual(["u"]);
      expect(isAllowedUrl(url.searchParams.get("u")!, [TCGPLAYER_HOST])).toBe(
        true,
      );
    },
  );

  test.each<RetailerFinish>(["normal", "foil", "etched"])(
    "%s: the tagged link wraps that finish's destination",
    (finish) => {
      const c = card({ finish, tcgplayerEtchedId: 227001 });
      const tagged = tcgplayerLink(c, BASE)!;
      expect(new URL(tagged.href).searchParams.get("u")).toBe(
        tcgplayerDestination(c),
      );
    },
  );

  test("a search destination is encoded whole inside u", () => {
    const link = tcgplayerLink(card({ tcgplayerId: null }), BASE)!;
    expect(new URL(link.href).searchParams.get("u")).toBe(SEARCH);
    expect(link.href.split("?")[1]).not.toContain("&");
  });
});

// Critique M5: the comments do not claim more than the sources show.
describe("the module's comments", () => {
  const source = readFileSync(path.join(__dirname, "tcgplayer.ts"), "utf8");

  test("mark the pxf.io host and the base-plus-u shape as unverified until enrollment", () => {
    expect(source).toMatch(
      /tcgplayer\.pxf\.io[\s\S]{0,120}unverified until enrollment/,
    );
    expect(source).toMatch(/`u` alone[\s\S]{0,120}unverified until enrollment/);
    expect(source).not.toMatch(/verified live/i);
  });
});

describe("link base parsing (T3)", () => {
  test("a well-formed base is kept as given", () => {
    expect(parseTcgplayerLinkBase(BASE)).toBe(BASE);
    expect(
      parseTcgplayerLinkBase("https://partner.tcgplayer.com/c/1/2/3"),
    ).toBe("https://partner.tcgplayer.com/c/1/2/3");
  });

  test.each([
    undefined,
    "",
    " ",
    "replace-me",
    "<partnerId>",
    "https://tcgplayer.pxf.io/c/<partnerId>/<adId>/<campaignId>",
    "https://tcgplayer.pxf.io/c/0/0/0",
    "https://tcgplayer.pxf.io/c/01/2/3",
    "https://tcgplayer.pxf.io/c/1/2",
    "https://tcgplayer.pxf.io/c/1/2/3/",
    "https://tcgplayer.pxf.io/c/1/2/3/4",
    "https://tcgplayer.pxf.io/c/1/2/3?u=https://evil.example",
    "https://tcgplayer.pxf.io/c/1/2/3#x",
    " https://tcgplayer.pxf.io/c/1/2/3",
    "https://tcgplayer.pxf.io/c/1/2/3\n",
    "http://tcgplayer.pxf.io/c/1/2/3",
    "//tcgplayer.pxf.io/c/1/2/3",
    "https://evil.example/c/1/2/3",
    "https://tcgplayer.pxf.io.evil.example/c/1/2/3",
    "https://tcgplayer-pxf.io/c/1/2/3",
    "https://user@tcgplayer.pxf.io/c/1/2/3",
    "https://tcgplayer.pxf.io:8443/c/1/2/3",
    "https://www.tcgplayer.com/c/1/2/3",
    "javascript:alert(1)",
  ])("%j reads as unset and gives no link", (raw) => {
    expect(parseTcgplayerLinkBase(raw)).toBe(null);
    // Omitted, never a plain link, never a link on the malformed base.
    expect(tcgplayerLink(card(), raw ?? null)).toBe(null);
    expect(tcgplayerLink(card({ tcgplayerId: null }), raw ?? null)).toBe(null);
  });
});
