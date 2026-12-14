// S7.1 T12 (AC-6; S7.1d7, S7.1d8, Deviation 3): the link preview from a stub
// lookup, and T13 (AC-7): the metadata path runs no evaluation, no history
// read and no preference read, and reads the request's rate only for a CAD
// link (S7.1d16), through the route's own generateMetadata with its
// collaborators spied.
import { KIND_LABELS } from "@/lib/copy/result-labels";
import { SHARE_COPY } from "@/lib/copy/share";
import { ScryfallApiError } from "@/lib/scryfall";
import { ThrottleBacklogError } from "@/lib/throttle";
import type { Metadata } from "next";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { shareMetadata, type NamedLookup } from "./share-metadata";

const spies = vi.hoisted(() => ({
  buildEvaluation: vi.fn(),
  getPriceHistory: vi.fn(),
  getHistoryFreshness: vi.fn(),
  requestRate: vi.fn(),
  todaysRate: vi.fn(),
  readPreference: vi.fn(),
  namedLookup: vi.fn(),
}));
vi.mock("@/lib/evaluation/build-evaluation", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/evaluation/build-evaluation")>();
  return {
    ...actual,
    buildEvaluation: spies.buildEvaluation,
    defaultEvaluationDeps: {
      ...actual.defaultEvaluationDeps,
      reader: {
        getPriceHistory: spies.getPriceHistory,
        getHistoryFreshness: spies.getHistoryFreshness,
      },
    },
  };
});
vi.mock("../currency-rate", () => ({
  requestRate: spies.requestRate,
  todaysRate: spies.todaysRate,
  readPreference: spies.readPreference,
}));
vi.mock("@/lib/scryfall-named-cache", () => ({
  namedLookup: spies.namedLookup,
}));

const { generateMetadata } = await import("./page");

const DESCRIPTION = SHARE_COPY.ogDescription;
const GENERIC = SHARE_COPY.ogTitleGeneric;

/** The metadata object T12 expects for `title`. */
const expected = (title: string): Metadata => ({
  title: { absolute: title },
  description: DESCRIPTION,
  openGraph: { title, description: DESCRIPTION },
  twitter: { card: "summary", title, description: DESCRIPTION },
  robots: { index: false, follow: false },
});

const resolvesTo = (name: string) => vi.fn<NamedLookup>(async () => ({ name }));
const throwing = (error: unknown) =>
  vi.fn<NamedLookup>(async () => {
    throw error;
  });

const RATE = { rateE4: 14371, date: "2026-12-11" };
const usableRate = () => vi.fn(async () => RATE);
const noRate = () => vi.fn(async () => null);

/** shareMetadata with a usable rate unless the test gives its own. */
const share = (
  card: string,
  search: Record<string, string | string[]>,
  lookup: NamedLookup,
  rate: () => Promise<typeof RATE | null> = usableRate(),
) => shareMetadata(card, search, lookup, rate);

beforeEach(() => {
  for (const spy of Object.values(spies)) spy.mockReset();
});

describe("shareMetadata (S7.1 T12, AC-6)", () => {
  test("(a) a resolved USD check: the ruled title, the description, text-only Open Graph and Twitter, noindex", async () => {
    const lookup = resolvesTo("Esper Sentinel");
    expect(await share("Esper%20Sentinel", { price: "74.99" }, lookup)).toEqual(
      expected("Esper Sentinel at $74.99 | Mox Market"),
    );
    expect(lookup).toHaveBeenCalledExactlyOnceWith("Esper Sentinel");
  });

  test("(b) a fuzzy path uses the resolved name, never the path text", async () => {
    const meta = await share(
      "esper%20sentinal",
      { price: "74.99" },
      resolvesTo("Esper Sentinel"),
    );
    expect(meta).toEqual(expected("Esper Sentinel at $74.99 | Mox Market"));
    expect(JSON.stringify(meta)).not.toContain("sentinal");
  });

  test("(c) a CAD check shows the typed amount in CA$", async () => {
    expect(
      await share(
        "Esper%20Sentinel",
        { price: "100", cur: "cad" },
        resolvesTo("Esper Sentinel"),
      ),
    ).toEqual(expected("Esper Sentinel at CA$100.00 | Mox Market"));
  });

  test("(d) a grouped price is formatted by the money formatter", async () => {
    expect(
      await share(
        "Esper%20Sentinel",
        { price: "1,234.5" },
        resolvesTo("Esper Sentinel"),
      ),
    ).toEqual(expected("Esper Sentinel at $1,234.50 | Mox Market"));
  });

  test.each<[string, unknown]>([
    ["a 404", new ScryfallApiError(404, "not_found", "x")],
    [
      "an ambiguous 404",
      new ScryfallApiError(404, "not_found", "x", "ambiguous"),
    ],
    ["a 503", new ScryfallApiError(503, "unknown", "x")],
    ["a throttle backlog", new ThrottleBacklogError(5000)],
    ["a network failure", new TypeError("fetch failed")],
  ])("(e) the lookup throws %s: the generic title", async (_name, error) => {
    expect(
      await share("Esper%20Sentinel", { price: "74.99" }, throwing(error)),
    ).toEqual(expected(GENERIC));
  });

  test.each<[string, Record<string, string | string[]>]>([
    ["price=abc", { price: "abc" }],
    ["cur=eur", { price: "74.99", cur: "eur" }],
    ["finish=etched", { price: "74.99", finish: "etched" }],
    ["printing=bad", { price: "74.99", printing: "bad" }],
    ["a repeated price", { price: ["1", "2"] }],
    ["no price", {}],
  ])("(f) %s: the generic title and no lookup", async (_name, search) => {
    const lookup = resolvesTo("Esper Sentinel");
    expect(await share("Esper%20Sentinel", search, lookup)).toEqual(
      expected(GENERIC),
    );
    expect(lookup).not.toHaveBeenCalled();
  });

  test.each(["%2E%2E", "Esper%E0%A4%A"])(
    "(g) the card segment %s is not_found: the generic title and no lookup",
    async (segment) => {
      const lookup = resolvesTo("Esper Sentinel");
      expect(await share(segment, { price: "1" }, lookup)).toEqual(
        expected(GENERIC),
      );
      expect(lookup).not.toHaveBeenCalled();
    },
  );

  test("(i) a CAD link with no usable rate: the generic title and no lookup, as the page answers it without Scryfall (critique S71-CACHE-1)", async () => {
    const lookup = resolvesTo("Esper Sentinel");
    const rate = noRate();
    expect(
      await share(
        "Esper%20Sentinel",
        { price: "100", cur: "cad" },
        lookup,
        rate,
      ),
    ).toEqual(expected(GENERIC));
    expect(rate).toHaveBeenCalledOnce();
    expect(lookup).not.toHaveBeenCalled();
  });

  test("(j) a CAD amount whose USD cents fall outside the engine's range: the generic title and no lookup (critique S71-CACHE-1)", async () => {
    // At 0.9000 CAD per USD, CA$100,000 is about US$111,111: over the cap.
    const lookup = resolvesTo("Esper Sentinel");
    const rate = vi.fn(async () => ({ rateE4: 9000, date: "2026-12-11" }));
    expect(
      await share(
        "Esper%20Sentinel",
        { price: "100000", cur: "cad" },
        lookup,
        rate,
      ),
    ).toEqual(expected(GENERIC));
    expect(lookup).not.toHaveBeenCalled();
  });

  test("(k) a USD link never reads the rate", async () => {
    const rate = usableRate();
    await share(
      "Esper%20Sentinel",
      { price: "74.99" },
      resolvesTo("Esper Sentinel"),
      rate,
    );
    await share(
      "Esper%20Sentinel",
      { price: "74.99", cur: "usd" },
      resolvesTo("Esper Sentinel"),
      rate,
    );
    expect(rate).not.toHaveBeenCalled();
  });

  test("(h) no image, no kind, no delta in any case", async () => {
    const cases = await Promise.all([
      share(
        "Esper%20Sentinel",
        { price: "74.99" },
        resolvesTo("Esper Sentinel"),
      ),
      share(
        "Esper%20Sentinel",
        { price: "100", cur: "cad" },
        resolvesTo("Esper Sentinel"),
      ),
      share("Esper%20Sentinel", { price: "74.99" }, throwing(new Error("x"))),
      share("Esper%20Sentinel", { price: "abc" }, resolvesTo("x")),
    ]);
    for (const meta of cases) {
      expect(meta.openGraph).not.toHaveProperty("images");
      expect(meta.twitter).not.toHaveProperty("images");
      const json = JSON.stringify(meta);
      for (const label of Object.values(KIND_LABELS)) {
        expect(json).not.toMatch(new RegExp(`\\b${label}\\b`));
      }
      expect(json).not.toContain("%");
      expect(json).not.toMatch(/below|above/i);
    }
  });
});

describe("generateMetadata reads nothing else (S7.1 T13, AC-7)", () => {
  const meta = (card: string, search: Record<string, string>) =>
    generateMetadata({
      params: Promise.resolve({ card }),
      searchParams: Promise.resolve(search),
    });

  test("across T12's resolved, unresolved, invalid and CAD URLs, only the named lookup runs, and the request's rate only for the CAD link", async () => {
    spies.todaysRate.mockResolvedValue(RATE);
    spies.namedLookup.mockImplementation(async (name: string) => {
      if (name === "Zzzz Not A Card") {
        throw new ScryfallApiError(404, "not_found", "x");
      }
      return { name: "Esper Sentinel" };
    });
    expect(await meta("Esper%20Sentinel", { price: "74.99" })).toEqual(
      expected("Esper Sentinel at $74.99 | Mox Market"),
    );
    expect(await meta("Zzzz%20Not%20A%20Card", { price: "74.99" })).toEqual(
      expected(GENERIC),
    );
    expect(await meta("Esper%20Sentinel", { price: "abc" })).toEqual(
      expected(GENERIC),
    );
    expect(
      await meta("Esper%20Sentinel", { price: "100", cur: "cad" }),
    ).toEqual(expected("Esper Sentinel at CA$100.00 | Mox Market"));
    expect(spies.namedLookup).toHaveBeenCalledTimes(3);
    // The request-cached rate the page's own CAD evaluation reads (S7.1d16).
    expect(spies.todaysRate).toHaveBeenCalledOnce();
    for (const name of [
      "buildEvaluation",
      "getPriceHistory",
      "getHistoryFreshness",
      "requestRate",
      "readPreference",
    ] as const) {
      expect(spies[name], name).not.toHaveBeenCalled();
    }
  });
});
