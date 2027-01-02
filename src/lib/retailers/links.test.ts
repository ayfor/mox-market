// S13.1 T6 (AC-2), T7 (AC-3, AC-4), T8 (AC-8): encoding, the host allowlist,
// the registry and the independence of the links from the recommendation.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { isAllowedUrl, MAX_NAME_LENGTH, searchName } from "./allowlist";
import { CK_HOST, ckLink } from "./card-kingdom";
import {
  buildRetailerLinks,
  enrolledPrograms,
  parseRetailerConfig,
  RETAILER_ENV,
} from "./links";
import { TCGPLAYER_HOST, TCGPLAYER_TRACKING_HOSTS } from "./tcgplayer";
import {
  ENABLED_RETAILERS,
  NO_AFFILIATES,
  RETAILER_IDS,
  type RetailerCard,
  type RetailerConfig,
  type RetailerFinish,
} from "./types";

const BASE = "https://tcgplayer.pxf.io/c/1234567/7654321/21018";
const BOTH: RetailerConfig = {
  tcgplayerLinkBase: BASE,
  ckPartner: "moxmarket",
};
const ONLY_TCGPLAYER: RetailerConfig = {
  ...NO_AFFILIATES,
  tcgplayerLinkBase: BASE,
};
const HOSTS = [TCGPLAYER_HOST, ...TCGPLAYER_TRACKING_HOSTS, CK_HOST];
const card = (over: Partial<RetailerCard> = {}): RetailerCard => ({
  name: "Esper Sentinel",
  set: "mh2",
  collectorNumber: "12",
  finish: "normal",
  tcgplayerId: null,
  tcgplayerEtchedId: null,
  ...over,
});

const HOSTILE = [
  "Fire // Ice",
  "R&D's Secret Lair",
  "Who / What / When / Where / Why",
  "Question Elemental?",
  "#1 & only",
  'Kongming, "Sleeping Dragon"',
  "Lim-Dûl's Vault",
  "+2 Mace",
  "100% = all",
  "<script>alert(1)</script>",
  "javascript:alert(1)",
  "https://evil.example/@www.tcgplayer.com",
  "x&partner=evil&partner_args=1",
  "x&u=https://evil.example",
  "a\r\nSet-Cookie: x=1",
  "../../admin",
  "@evil.example",
  "\\\\evil.example\\share",
  "🧙 Wizard",
];

describe("encoding and the allowlist (T6)", () => {
  test.each(HOSTILE)("%j stays inside its query value", (name) => {
    // No identifier, no link, whatever the name (the unset rule is "omit").
    expect(buildRetailerLinks(card({ name }), NO_AFFILIATES)).toEqual([]);
    const links = buildRetailerLinks(card({ name }), BOTH);
    expect(links.map((l) => l.retailer)).toEqual([...ENABLED_RETAILERS]);
    const expected = searchName(name);
    // The registry's links, and the held builder called directly.
    for (const link of [...links, ckLink(card({ name }), "moxmarket")!]) {
      expect(isAllowedUrl(link.href, HOSTS)).toBe(true);
      expect(link.href).not.toMatch(/[\s<>"'\\]/);
      const url = new URL(link.href);
      expect(url.hash).toBe("");
      if (link.retailer === "ck") {
        expect(url.hostname).toBe(CK_HOST);
        expect(url.pathname).toBe("/catalog/search");
        expect(url.searchParams.get("filter[name]")).toBe(expected);
        expect(url.searchParams.getAll("partner")).toEqual(["moxmarket"]);
        expect(url.searchParams.has("partner_args")).toBe(false);
      } else {
        expect(TCGPLAYER_TRACKING_HOSTS).toContain(url.hostname);
        expect(url.pathname).toBe("/c/1234567/7654321/21018");
        expect([...url.searchParams.keys()]).toEqual(["u"]);
        const inner = new URL(url.searchParams.get("u")!);
        expect(inner.protocol).toBe("https:");
        expect(inner.hostname).toBe(TCGPLAYER_HOST);
        expect(inner.pathname).toBe("/search/magic/product");
        expect(inner.searchParams.get("q")).toBe(expected);
        expect([...inner.searchParams.keys()]).toEqual([
          "productLineName",
          "q",
          "view",
        ]);
      }
    }
  });

  test("set and collector number never reach a URL", () => {
    const links = buildRetailerLinks(
      card({ set: "zz&x=1", collectorNumber: "9?y=2#z" }),
      BOTH,
    );
    expect(links).toHaveLength(1);
    for (const link of links) {
      expect(decodeURIComponent(link.href)).not.toMatch(/zz&x|y=2/);
    }
  });

  test("searchName: front face, trimmed, control characters out, bounded", () => {
    expect(searchName("  Fire // Ice ")).toBe("Fire");
    expect(searchName("a\u0000b\u007fc")).toBe("a b c");
    expect(searchName("")).toBe(null);
    expect(searchName("\n\t")).toBe(null);
    expect(searchName("x".repeat(MAX_NAME_LENGTH))).not.toBe(null);
    expect(searchName("x".repeat(MAX_NAME_LENGTH + 1))).toBe(null);
  });

  test("an empty or over-long name gives no search link at all", () => {
    expect(buildRetailerLinks(card({ name: "" }), BOTH)).toEqual([]);
    expect(
      buildRetailerLinks(card({ name: "x".repeat(MAX_NAME_LENGTH + 1) }), BOTH),
    ).toEqual([]);
  });

  test.each([
    ["https://www.tcgplayer.com/product/1", true],
    ["http://www.tcgplayer.com/product/1", false],
    ["https://tcgplayer.com/product/1", false],
    ["https://www.tcgplayer.com.evil.example/product/1", false],
    ["https://evil.example/?www.tcgplayer.com", false],
    ["https://user:pw@www.tcgplayer.com/", false],
    ["https://www.tcgplayer.com@evil.example/", false],
    ["https://www.tcgplayer.com:444/", false],
    ["//www.tcgplayer.com/", false],
    ["javascript:alert(1)", false],
    ["data:text/html,x", false],
    ["", false],
    ["not a url", false],
  ])("isAllowedUrl(%j) is %s", (href, allowed) => {
    expect(isAllowedUrl(href, [TCGPLAYER_HOST])).toBe(allowed);
  });
});

describe("the registry (T7)", () => {
  const FINISHES: RetailerFinish[] = ["normal", "foil", "etched"];

  // Ruling mox-pr57-unset-rule = omit.
  test.each(FINISHES)("%s: no identifier, no link", (finish) => {
    const c = card({ finish, tcgplayerId: 240035, tcgplayerEtchedId: 227001 });
    expect(buildRetailerLinks(c, NO_AFFILIATES)).toEqual([]);
  });

  test.each(FINISHES)(
    "%s: TCGplayer alone once its identifier is set",
    (finish) => {
      const c = card({
        finish,
        tcgplayerId: 240035,
        tcgplayerEtchedId: 227001,
      });
      const links = buildRetailerLinks(c, ONLY_TCGPLAYER);
      expect(links.map((l) => l.retailer)).toEqual(["tcgplayer"]);
      expect(new URL(links[0].href).searchParams.get("u")).toBe(
        `https://www.tcgplayer.com/product/${finish === "etched" ? 227001 : 240035}`,
      );
      expect(Object.keys(links[0]).sort()).toEqual([
        "href",
        "name",
        "retailer",
      ]);
    },
  );

  // Ruling mox-pr57-card-kingdom = tcg-only: the second retailer is held.
  describe("Card Kingdom is held", () => {
    test("the enabled list is TCGplayer alone, a subset of the builders", () => {
      expect(ENABLED_RETAILERS).toEqual(["tcgplayer"]);
      expect(RETAILER_IDS).toEqual(["tcgplayer", "ck"]);
    });

    test.each(FINISHES)(
      "%s: a valid partner name handed straight to the registry builds no link",
      (finish) => {
        const c = card({ finish, tcgplayerId: 240035 });
        // Its own builder would build one, so the hold is what stops it.
        expect(ckLink(c, "moxmarket")).not.toBe(null);
        expect(
          buildRetailerLinks(c, { ...NO_AFFILIATES, ckPartner: "moxmarket" }),
        ).toEqual([]);
        const both = buildRetailerLinks(c, BOTH);
        expect(both.map((l) => l.retailer)).toEqual(["tcgplayer"]);
        expect(JSON.stringify(both)).not.toMatch(/cardkingdom|Card Kingdom/i);
      },
    );

    test("its variable is not read, even when set", () => {
      expect(parseRetailerConfig({ CARDKINGDOM_PARTNER: "moxmarket" })).toEqual(
        NO_AFFILIATES,
      );
      expect(
        parseRetailerConfig({
          TCGPLAYER_AFFILIATE_LINK_BASE: BASE,
          CARDKINGDOM_PARTNER: "moxmarket",
        }),
      ).toEqual(ONLY_TCGPLAYER);
    });

    test("it is never named as a program", () => {
      expect(
        enrolledPrograms({ ...NO_AFFILIATES, ckPartner: "moxmarket" }),
      ).toEqual([]);
      expect(enrolledPrograms(BOTH)).toEqual(["TCGplayer"]);
    });
  });

  test("an unparsed identifier handed straight to the builder gives no link", () => {
    expect(
      buildRetailerLinks(card({ tcgplayerId: 240035 }), {
        tcgplayerLinkBase: "https://evil.example/c/1/2/3",
        ckPartner: "replace-me",
      }),
    ).toEqual([]);
  });

  test("parseRetailerConfig reads exactly the one variable", () => {
    expect(RETAILER_ENV).toEqual({
      tcgplayerLinkBase: "TCGPLAYER_AFFILIATE_LINK_BASE",
      ckPartner: "CARDKINGDOM_PARTNER",
    });
    expect(parseRetailerConfig({})).toEqual(NO_AFFILIATES);
    expect(parseRetailerConfig({ TCGPLAYER_AFFILIATE_LINK_BASE: "" })).toEqual(
      NO_AFFILIATES,
    );
    expect(
      parseRetailerConfig({
        TCGPLAYER_AFFILIATE_LINK_BASE: BASE,
        NEXT_PUBLIC_TCGPLAYER_AFFILIATE_LINK_BASE: "other",
      }),
    ).toEqual(ONLY_TCGPLAYER);
    const read: string[] = [];
    parseRetailerConfig(
      new Proxy(
        {},
        {
          get: (_t, key) => {
            read.push(String(key));
            return undefined;
          },
        },
      ),
    );
    expect(read).toEqual([RETAILER_ENV.tcgplayerLinkBase]);
  });

  test("the .env.example placeholder reads as unset", () => {
    const example = readFileSync(
      path.resolve(__dirname, "..", "..", "..", ".env.example"),
      "utf8",
    );
    const env: Record<string, string> = {};
    for (const line of example.split("\n")) {
      const m = /^([A-Z_]+)="?(.*?)"?$/.exec(line.trim());
      if (m) env[m[1]] = m[2];
    }
    expect(Object.keys(env)).toContain(RETAILER_ENV.tcgplayerLinkBase);
    expect(Object.keys(env)).not.toContain(RETAILER_ENV.ckPartner);
    expect(parseRetailerConfig(env)).toEqual(NO_AFFILIATES);
  });

  test("enrolledPrograms names only the configured programs", () => {
    expect(enrolledPrograms(NO_AFFILIATES)).toEqual([]);
    expect(enrolledPrograms(ONLY_TCGPLAYER)).toEqual(["TCGplayer"]);
    expect(
      enrolledPrograms({
        tcgplayerLinkBase: "https://evil.example/c/1/2/3",
        ckPartner: "replace-me",
      }),
    ).toEqual([]);
  });
});

describe("independence from the recommendation (T8)", () => {
  const SRC = path.resolve(__dirname, "..", "..");
  const strip = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const modules = readdirSync(__dirname).filter(
    (f) => f.endsWith(".ts") && !f.includes(".test"),
  );

  test("the scan sees every retailer module", () => {
    expect(modules.sort()).toEqual([
      "allowlist.ts",
      "card-kingdom.ts",
      "config.ts",
      "links.ts",
      "tcgplayer.ts",
      "types.ts",
    ]);
  });

  test.each(modules)(
    "%s imports only its siblings (config.ts also server-only)",
    (file) => {
      const code = strip(readFileSync(path.join(__dirname, file), "utf8"));
      const specifiers = [
        ...code.matchAll(/\bfrom\s+["']([^"']+)["']/g),
        ...code.matchAll(/\bimport\s+["']([^"']+)["']/g),
        ...code.matchAll(/\b(?:import|require)\s*\(\s*["']([^"']+)["']/g),
      ].map((m) => m[1]);
      for (const specifier of specifiers) {
        if (file === "config.ts" && specifier === "server-only") continue;
        expect(specifier, `${file} imports ${specifier}`).toMatch(
          /^\.\/[a-z-]+$/,
        );
      }
      expect(code).not.toMatch(/recommendation|\bkind\b|\bverdict\b/i);
      if (file !== "config.ts") expect(code).not.toContain("process.env");
    },
  );

  // Critique M3: by import specifier, so any import from the engine's
  // directory fails, whatever it is called.
  test.each([
    "components/retailer-links.tsx",
    "app/disclosures/page.tsx",
    "lib/copy/retailers.ts",
  ])("%s imports nothing from src/lib/recommendation", (file) => {
    const code = strip(readFileSync(path.join(SRC, file), "utf8"));
    const found = [
      ...code.matchAll(/\bfrom\s+["']([^"']+)["']/g),
      ...code.matchAll(/\bimport\s+["']([^"']+)["']/g),
      ...code.matchAll(/\b(?:import|require)\s*\(\s*["']([^"']+)["']/g),
    ].map((m) => m[1]);
    if (!file.includes("copy/")) expect(found.length).toBeGreaterThan(0);
    for (const specifier of found) {
      expect(specifier, `${file} imports ${specifier}`).not.toMatch(
        /(^|\/)recommendation(\/|$)/,
      );
    }
  });

  test("the links component takes no recommendation and is not a client module", () => {
    const code = strip(
      readFileSync(path.join(SRC, "components", "retailer-links.tsx"), "utf8"),
    );
    expect(code).not.toMatch(/["']use client["']/);
    expect(code).not.toMatch(/\bkind\b|\bverdict\b|Recommendation\b|signals/);
    expect(code).not.toMatch(/useState|useEffect|onClick/);
  });
});
