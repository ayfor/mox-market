// T1, T2 (AC-9; C1.52; S2.1d5): one price parser for the form and the
// server, and the result route's param guard.
import {
  MAX_ASKING_PRICE_CENTS,
  MIN_ASKING_PRICE_CENTS,
} from "@/lib/recommendation/limits";
import { describe, expect, test } from "vitest";
import {
  decodeCardSegment,
  normalisePrice,
  parseCardParam,
  parsePriceCents,
  parseResultParams,
  type ResultParams,
} from "./result-params";

describe("normalisePrice and parsePriceCents (T1)", () => {
  test("normalisePrice strips $, whitespace and thousands commas", () => {
    expect(normalisePrice(" $1,234.50 ")).toBe("1234.50");
    expect(normalisePrice("$ 74.99")).toBe("74.99");
    expect(normalisePrice("7 4.99\t")).toBe("74.99");
  });

  test.each([
    ["$74.99", 7499],
    [" 1,234.50 ", 123450],
    ["0.01", 1],
    ["100000", 10_000_000],
    ["$ 74.99", 7499],
    ["74.9", 7490],
    ["1", 100],
  ])("%j → %i cents", (raw, cents) => {
    expect(parsePriceCents(raw)).toBe(cents);
  });

  test.each([
    "74.999",
    "1e3",
    "0",
    "0.00",
    "-1",
    "",
    "100000.01",
    ".99",
    "74.",
    "１２",
    "NaN",
    "Infinity",
    "0x10",
    "1".repeat(40),
    "$",
    "12.3.4",
    "1000000",
  ])("rejects %j", (raw) => {
    expect(parsePriceCents(raw)).toBeNull();
  });

  test("commas only as thousands separators (ADV-3, S2.1d24)", () => {
    expect(parsePriceCents("74,99")).toBeNull();
    expect(parsePriceCents("0,50")).toBeNull();
    expect(parsePriceCents("1,5")).toBeNull();
    expect(parsePriceCents("1,00,000")).toBeNull();
    expect(parsePriceCents(",500")).toBeNull();
    expect(parsePriceCents("1,234.50")).toBe(123450);
    expect(parsePriceCents("1,000")).toBe(100000);
    expect(parsePriceCents("$100,000.00")).toBe(MAX_ASKING_PRICE_CENTS);
    expect(normalisePrice("74,99")).toBe("74,99");
    expect(normalisePrice("$ 1,000")).toBe("1000");
  });

  test("the accepted range is MIN_ASKING_PRICE_CENTS..MAX_ASKING_PRICE_CENTS", () => {
    expect(MIN_ASKING_PRICE_CENTS).toBe(1);
    expect(MAX_ASKING_PRICE_CENTS).toBe(10_000_000);
    expect(parsePriceCents("0.01")).toBe(MIN_ASKING_PRICE_CENTS);
    expect(parsePriceCents("100000.00")).toBe(MAX_ASKING_PRICE_CENTS);
    expect(parsePriceCents("0.00")).toBeNull();
    expect(parsePriceCents("100000.01")).toBeNull();
  });
});

const enc = encodeURIComponent;
const ok = (r: ResultParams) => {
  if (r.kind !== "ok") throw new Error(`expected ok, got ${r.kind}`);
  return r;
};

describe("parseResultParams (T2)", () => {
  test.each([
    ["a 200-char card", "x".repeat(200)],
    ["142 code points", "x".repeat(142)],
    ["a whitespace-only card", "   "],
    ["an empty card", ""],
    ["U+0000", "Esper\u0000Sentinel"],
    ["U+0007", "Esper\u0007Sentinel"],
    ["U+007F", "Esper\u007fSentinel"],
    ["U+0085", "Esper\u0085Sentinel"],
    ["a tab", "Esper\tSentinel"],
    ['the dot segment "."', "."],
    ['the dot segment ".."', ".."],
    ['" .. " (trimmed to a dot segment)', " .. "],
  ])("%s is not_found", (_name, card) => {
    expect(parseResultParams(enc(card), { price: "1" })).toEqual({
      kind: "not_found",
    });
  });

  test("a malformed percent encoding is not_found", () => {
    expect(parseResultParams("Esper%E0%A4%A", { price: "1" })).toEqual({
      kind: "not_found",
    });
    expect(decodeCardSegment("100%")).toBeNull();
  });

  test.each([
    ["141 code points", "x".repeat(141)],
    ["Lim-Dûl's Vault", "Lim-Dûl's Vault"],
    ["Fire // Ice", "Fire // Ice"],
    ["+2 Mace", "+2 Mace"],
    ["Question Elemental?", "Question Elemental?"],
    ["a 141-emoji card", "\u{1F0CF}".repeat(141)],
  ])("%s passes, decoded exactly once", (_name, card) => {
    expect(ok(parseResultParams(enc(card), { price: "1" })).card).toBe(card);
  });

  test("the segment is decoded once: %2541 stays %41", () => {
    expect(ok(parseResultParams("a%2541b", { price: "1" })).card).toBe("a%41b");
    expect(
      ok(parseResultParams("Esper%20Sentinel", { price: "74.99" })).card,
    ).toBe("Esper Sentinel");
  });

  test('dot segments only: "..." and ".Esper" are names (ADV-6)', () => {
    expect(parseCardParam("...")).toBe("...");
    expect(parseCardParam(".Esper")).toBe(".Esper");
    expect(parseCardParam("..")).toBeNull();
    expect(parseCardParam(".")).toBeNull();
  });

  test("a lone surrogate is rejected; a valid pair passes (S2.4 ADV-2)", () => {
    expect(parseCardParam("Esper\uD800")).toBeNull();
    expect(parseCardParam("\uDC00Sentinel")).toBeNull();
    expect(parseCardParam("Esper \uDE00\uD83D")).toBeNull();
    expect(parseCardParam("Esper 😀")).toBe("Esper \u{1F600}");
    // A segment that would decode to a surrogate is malformed UTF-8 to
    // decodeURIComponent, so the route never sees one either.
    expect(parseResultParams("Esper%ED%A0%80", { price: "1" })).toEqual({
      kind: "not_found",
    });
  });

  test("the card is trimmed", () => {
    expect(
      ok(parseResultParams(enc("  Esper Sentinel "), { price: "1" })).card,
    ).toBe("Esper Sentinel");
    expect(parseCardParam("\u{1F0CF}".repeat(142))).toBeNull();
  });

  test("finish: absent → normal, foil → foil", () => {
    expect(ok(parseResultParams("Esper", { price: "1" })).finish).toBe(
      "normal",
    );
    expect(
      ok(parseResultParams("Esper", { price: "1", finish: "normal" })).finish,
    ).toBe("normal");
    expect(
      ok(parseResultParams("Esper", { price: "1", finish: "foil" })).finish,
    ).toBe("foil");
  });

  test.each([
    ["etched", "etched"],
    ["Foil", "Foil"],
    ["empty", ""],
    ["an array", ["foil", "foil"]],
  ])("finish %s → the form with the error", (_name, finish) => {
    expect(parseResultParams("Esper", { price: "74.99", finish })).toEqual({
      kind: "form",
      card: "Esper",
      price: "74.99",
      error: true,
      priceCurrency: null,
    });
  });

  test("price absent or blank → the form without the error", () => {
    expect(parseResultParams("Esper", {})).toEqual({
      kind: "form",
      card: "Esper",
      price: "",
      error: false,
      priceCurrency: null,
    });
    expect(parseResultParams("Esper", { price: "  " })).toEqual({
      kind: "form",
      card: "Esper",
      price: "  ",
      error: false,
      priceCurrency: null,
    });
  });

  test.each([["74.999"], ["1e3"], ["0"], ["100000.01"], ["abc"]])(
    "price %j → the form with the error, the typed price kept",
    (price) => {
      expect(parseResultParams("Esper", { price })).toEqual({
        kind: "form",
        card: "Esper",
        price,
        error: true,
        priceCurrency: null,
      });
    },
  );

  test("a repeated price (?price=1&price=2) → the form with the error", () => {
    expect(parseResultParams("Esper", { price: ["1", "2"] })).toEqual({
      kind: "form",
      card: "Esper",
      price: "1",
      error: true,
      priceCurrency: null,
    });
  });

  test("a valid query carries cents, finish and the Suspense key", () => {
    expect(parseResultParams("Esper%20Sentinel", { price: "$74.99" })).toEqual({
      kind: "ok",
      card: "Esper Sentinel",
      price: "$74.99",
      askingPriceCents: 7499,
      priceCurrency: "usd",
      curFromUrl: false,
      displayCurrency: "usd",
      finish: "normal",
      finishFromUrl: false,
      printing: null,
      paramsKey: "Esper Sentinel|7499|usd|usd|normal|",
    });
  });

  test("paramsKey differs when card, cents or finish differ, and is equal for 74.99 and $74.99", () => {
    const key = (card: string, search: Record<string, string>) =>
      ok(parseResultParams(card, search)).paramsKey;
    const base = key("Esper", { price: "74.99" });
    expect(key("Esper", { price: "$74.99" })).toBe(base);
    expect(key("Esper", { price: "74.99", finish: "normal" })).toBe(base);
    expect(key("Esper2", { price: "74.99" })).not.toBe(base);
    expect(key("Esper", { price: "74.98" })).not.toBe(base);
    expect(key("Esper", { price: "74.99", finish: "foil" })).not.toBe(base);
  });
});

// --- S2.3: the printing param ----------------------------------------------
const SLD_ID = "f8b6c532-b837-42b6-9ed2-0231d0779626";
const MH2_ID = "f3537373-ef54-4578-9d05-6216420ee349";
const FORM_ERROR = (price = "74.99") => ({
  kind: "form",
  card: "Esper",
  price,
  error: true,
  priceCurrency: null,
});

describe("the printing param (T1, AC-4, AC-9; C1.52)", () => {
  test("absent and printing= → printing null, the default printing", () => {
    expect(ok(parseResultParams("Esper", { price: "1" })).printing).toBeNull();
    expect(
      ok(parseResultParams("Esper", { price: "1", printing: "" })).printing,
    ).toBeNull();
  });

  test("the canonical sld id → that id; upper-cased → lower-cased", () => {
    expect(
      ok(parseResultParams("Esper", { price: "1", printing: SLD_ID })).printing,
    ).toBe(SLD_ID);
    expect(
      ok(
        parseResultParams("Esper", {
          price: "1",
          printing: SLD_ID.toUpperCase(),
        }),
      ).printing,
    ).toBe(SLD_ID);
  });

  test.each([
    ["abc", "abc"],
    ["the id without dashes", SLD_ID.replace(/-/g, "")],
    ["the id with a trailing space", `${SLD_ID} `],
    ["the id with a leading space", ` ${SLD_ID}`],
    ["37 characters", `${SLD_ID}0`],
    ["the id wrapped in braces", `{${SLD_ID}}`],
    ["a lone space", " "],
    ["sld-2123", "sld-2123"],
    ["../x", "../x"],
    ["%00", "%00"],
    ["a NUL character", "\u0000"],
    ["a non-hex UUID shape", "g8b6c532-b837-42b6-9ed2-0231d0779626"],
  ])("printing %s → the form with the error", (_name, printing) => {
    expect(parseResultParams("Esper", { price: "74.99", printing })).toEqual(
      FORM_ERROR(),
    );
  });

  test("a repeated printing → the form with the error, even when both are valid and equal", () => {
    expect(
      parseResultParams("Esper", {
        price: "74.99",
        printing: [SLD_ID, SLD_ID],
      }),
    ).toEqual(FORM_ERROR());
    expect(
      parseResultParams("Esper", {
        price: "74.99",
        printing: [SLD_ID, MH2_ID],
      }),
    ).toEqual(FORM_ERROR());
  });

  test("a malformed printing with a blank or missing price → the form with the error", () => {
    expect(parseResultParams("Esper", { price: "", printing: "abc" })).toEqual(
      FORM_ERROR(""),
    );
    expect(parseResultParams("Esper", { printing: "abc" })).toEqual(
      FORM_ERROR(""),
    );
  });

  test("a valid printing with a blank price → the form without the error", () => {
    expect(parseResultParams("Esper", { printing: SLD_ID })).toEqual({
      kind: "form",
      card: "Esper",
      price: "",
      error: false,
      priceCurrency: null,
    });
  });

  test("a valid printing with an invalid price → the form with the error", () => {
    expect(
      parseResultParams("Esper", { price: "74.999", printing: SLD_ID }),
    ).toEqual(FORM_ERROR("74.999"));
  });

  test("paramsKey differs between no printing, printing A and printing B, and is equal for the upper- and lower-case id", () => {
    const key = (search: Record<string, string>) =>
      ok(parseResultParams("Esper", { price: "74.99", ...search })).paramsKey;
    const none = key({});
    const a = key({ printing: SLD_ID });
    const b = key({ printing: MH2_ID });
    expect(new Set([none, a, b]).size).toBe(3);
    expect(key({ printing: SLD_ID.toUpperCase() })).toBe(a);
    expect(key({ printing: "" })).toBe(none);
    expect(a).toBe(`Esper|7499|usd|usd|normal|${SLD_ID}|auto`);
    expect(none).toBe("Esper|7499|usd|usd|normal|");
  });

  test.each([
    ["etched", { finish: "etched" }],
    ["Foil", { finish: "Foil" }],
    ["a repeated finish", { finish: ["foil", "foil"] }],
  ])(
    "finish %s with a valid printing → the form with the error",
    (_n, extra) => {
      expect(
        parseResultParams("Esper", {
          price: "74.99",
          printing: SLD_ID,
          ...extra,
        }),
      ).toEqual(FORM_ERROR());
    },
  );

  test("the AC-9 URL → ok with that printing and finish normal", () => {
    expect(
      parseResultParams("Esper%20Sentinel", {
        printing: SLD_ID,
        finish: "normal",
        price: "74.99",
      }),
    ).toEqual({
      kind: "ok",
      card: "Esper Sentinel",
      price: "74.99",
      askingPriceCents: 7499,
      priceCurrency: "usd",
      curFromUrl: false,
      displayCurrency: "usd",
      finish: "normal",
      finishFromUrl: true,
      printing: SLD_ID,
      paramsKey: `Esper Sentinel|7499|usd|usd|normal|${SLD_ID}`,
    });
  });

  test("a printing with no finish is marked, and keyed apart from the same URL with finish=normal (ruling 2026-11-03)", () => {
    const auto = parseResultParams("Esper", {
      price: "74.99",
      printing: SLD_ID,
    });
    const named = parseResultParams("Esper", {
      price: "74.99",
      printing: SLD_ID,
      finish: "normal",
    });
    expect(auto).toMatchObject({ finish: "normal", finishFromUrl: false });
    expect(named).toMatchObject({ finish: "normal", finishFromUrl: true });
    expect(ok(auto).paramsKey).toBe(`Esper|7499|usd|usd|normal|${SLD_ID}|auto`);
    expect(ok(named).paramsKey).toBe(`Esper|7499|usd|usd|normal|${SLD_ID}`);
    expect(
      parseResultParams("Esper", { price: "74.99", finish: "foil" }),
    ).toMatchObject({ finish: "foil", finishFromUrl: true });
  });
});

// --- S2.9: the cur param (T3, AC-4; S2.9d9, Deviation 3) ---------------------
describe("currency (S2.9)", () => {
  test("?price=100&cur=cad is ok with amount 10000, price currency cad, display cad", () => {
    expect(
      parseResultParams("Esper", { price: "100", cur: "cad" }),
    ).toMatchObject({
      kind: "ok",
      askingPriceCents: 10000,
      priceCurrency: "cad",
      curFromUrl: true,
      displayCurrency: "cad",
    });
  });

  test("cur=CAD and cur=Usd are lower-cased", () => {
    expect(
      ok(parseResultParams("Esper", { price: "100", cur: "CAD" }))
        .priceCurrency,
    ).toBe("cad");
    expect(
      ok(parseResultParams("Esper", { price: "100", cur: "Usd" }))
        .priceCurrency,
    ).toBe("usd");
  });

  test("no cur is a USD price with curFromUrl false; the display follows the preference", () => {
    const none = ok(parseResultParams("Esper", { price: "100" }));
    expect(none).toMatchObject({
      priceCurrency: "usd",
      curFromUrl: false,
      displayCurrency: "usd",
    });
    const pref = ok(parseResultParams("Esper", { price: "100" }, "cad"));
    expect(pref).toMatchObject({
      priceCurrency: "usd",
      curFromUrl: false,
      displayCurrency: "cad",
    });
  });

  test("a URL cur wins over the preference (S2.9d9)", () => {
    expect(
      ok(parseResultParams("Esper", { price: "100", cur: "usd" }, "cad"))
        .displayCurrency,
    ).toBe("usd");
    expect(
      ok(parseResultParams("Esper", { price: "100", cur: "cad" }, "usd"))
        .displayCurrency,
    ).toBe("cad");
  });

  test.each([
    ["eur", "eur"],
    ["empty", ""],
    ["a repeated cur", ["usd", "cad"]],
    ["a repeated equal cur", ["cad", "cad"]],
    ["usd with a space", "usd "],
  ])("cur %s → the form with the error, never read as USD", (_n, cur) => {
    expect(parseResultParams("Esper", { price: "100", cur })).toEqual({
      kind: "form",
      card: "Esper",
      price: "100",
      error: true,
      priceCurrency: null,
    });
  });

  test("an invalid cur with a blank price is the form with the error; a valid one keeps its currency", () => {
    expect(parseResultParams("Esper", { cur: "eur" })).toMatchObject({
      kind: "form",
      error: true,
    });
    expect(parseResultParams("Esper", { cur: "cad" })).toEqual({
      kind: "form",
      card: "Esper",
      price: "",
      error: false,
      priceCurrency: "cad",
    });
  });

  test("paramsKey differs between cur=usd and cur=cad, and between display currencies", () => {
    const key = (search: Record<string, string>, pref: "usd" | "cad" | null) =>
      ok(parseResultParams("Esper", { price: "100", ...search }, pref))
        .paramsKey;
    expect(key({ cur: "usd" }, null)).toBe("Esper|10000|usd|usd|normal|");
    expect(key({ cur: "cad" }, null)).toBe("Esper|10000|cad|cad|normal|");
    expect(key({}, "cad")).toBe("Esper|10000|usd|cad|normal|");
    expect(key({}, null)).toBe("Esper|10000|usd|usd|normal|");
    expect(
      new Set([
        key({ cur: "usd" }, null),
        key({ cur: "cad" }, null),
        key({}, "cad"),
      ]).size,
    ).toBe(3);
  });
});
