// S7.1 T14 (AC-7; S7.1d11 to S7.1d13): call counts for the shared, cached
// named lookup, with next/cache mocked by an in-memory store that honours
// `revalidate` and fetch stubbed to count /cards/named requests. React's
// cache() memoises only inside a server request, so each call here is its
// own request scope: every count below is the cross-request cache's.
import {
  ESPER_PRINTS_URI,
  ESPER_SENTINEL_PRINTS,
  MH2_12_ID,
  scryfallCard,
} from "@/lib/__fixtures__/esper-sentinel-prints";
import { classifyLookupError } from "@/lib/evaluation/lookup-miss";
import type { NextCacheStore } from "@/test/next-cache-store";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { NAMED_LOOKUP_REVALIDATE_SECONDS } from "./evaluation/consts";
import { ScryfallApiError } from "./scryfall";
import { throttle } from "./throttle";

const store = vi.hoisted(
  (): NextCacheStore => ({ entries: new Map(), created: [], now: 0 }),
);
vi.mock("next/cache", async () => {
  const { nextCacheModule } = await import("@/test/next-cache-store");
  return nextCacheModule(store);
});
vi.mock("./throttle", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./throttle")>();
  return { ...actual, throttle: vi.fn(() => Promise.resolve()) };
});
// The page's request context: no preference, no rate (USD only here).
vi.mock("@/app/currency-rate", () => ({
  readPreference: async () => null,
  todaysRate: async () => null,
  requestRate: async () => ({ status: "unavailable", why: "missing" }),
}));

const { namedLookup, normaliseCardName, NAMED_LOOKUP_KEY_PARTS } =
  await import("./scryfall-named-cache");
const { default: ResultPage, generateMetadata } =
  await import("@/app/[card]/page");
const { ResultPanel } = await import("@/app/[card]/result-panel");

const ESPER = scryfallCard({
  id: MH2_12_ID,
  name: "Esper Sentinel",
  prices: {
    usd: "59.17",
    usd_foil: "76.47",
    usd_etched: null,
    eur: null,
    eur_foil: null,
    tix: null,
  },
});

const fetchMock = vi.fn<typeof fetch>();
const namedCalls = () =>
  fetchMock.mock.calls.filter(([url]) => String(url).includes("/cards/named"));

const notFound = () =>
  new Response(
    JSON.stringify({
      object: "error",
      code: "not_found",
      status: 404,
      details: "x",
    }),
    { status: 404 },
  );

/** Scryfall: the named card for any name but "zzzz…", and the prints list. */
function scryfallUp() {
  fetchMock.mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/cards/named")) {
      return url.toLowerCase().includes("zzzz")
        ? notFound()
        : Response.json(ESPER);
    }
    if (url === ESPER_PRINTS_URI) {
      return Response.json({
        object: "list",
        has_more: false,
        data: ESPER_SENTINEL_PRINTS,
      });
    }
    throw new Error(`unexpected ${url}`);
  });
}

beforeEach(() => {
  store.entries.clear();
  store.now = 0;
  fetchMock.mockReset();
  vi.mocked(throttle).mockClear();
  vi.stubGlobal("fetch", fetchMock);
  scryfallUp();
});

/** Every element in an unrendered tree, depth first. */
function elementsIn(node: ReactNode): ReactElement[] {
  if (Array.isArray(node)) return node.flatMap(elementsIn);
  if (!isValidElement(node)) return [];
  const props = node.props as { children?: ReactNode };
  return [node, ...elementsIn(props.children)];
}

const route = (card: string, search: Record<string, string>) => ({
  params: Promise.resolve({ card }),
  searchParams: Promise.resolve(search),
});

describe("the named lookup's call counts (S7.1 T14, AC-7)", () => {
  test("(a) two metadata requests and one page render for one card: exactly one named fetch", async () => {
    const meta1 = await generateMetadata(
      route("Esper%20Sentinel", { price: "74.99" }),
    );
    const meta2 = await generateMetadata(
      route("Esper%20Sentinel", { price: "74.99" }),
    );
    expect(meta1.openGraph?.title).toBe(
      "Esper Sentinel at $74.99 | Mox Market",
    );
    expect(meta2).toEqual(meta1);
    const tree = await ResultPage(
      route("Esper%20Sentinel", { price: "74.99" }),
    );
    const panel = elementsIn(tree).find((e) => e.type === ResultPanel)!;
    const rendered = await ResultPanel(
      panel.props as Parameters<typeof ResultPanel>[0],
    );
    expect(isValidElement(rendered)).toBe(true);
    expect(namedCalls()).toHaveLength(1);
    // The page's prints search is uncached: it ran, once, for the render.
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url) === ESPER_PRINTS_URI),
    ).toHaveLength(1);
  });

  test("(b) spellings that differ only in case and spaces share one entry", async () => {
    expect(normaliseCardName("  Esper  Sentinel ")).toBe("esper sentinel");
    await namedLookup("Esper Sentinel");
    await namedLookup("esper sentinel");
    await namedLookup("  Esper  Sentinel ");
    expect(namedCalls()).toHaveLength(1);
    expect(store.entries.size).toBe(1);
  });

  test("(c) three concurrent cold calls on one instance: one fetch", async () => {
    const cards = await Promise.all([
      namedLookup("Esper Sentinel"),
      namedLookup("Esper Sentinel"),
      namedLookup("esper sentinel"),
    ]);
    expect(namedCalls()).toHaveLength(1);
    expect(cards.map((c) => c.id)).toEqual([MH2_12_ID, MH2_12_ID, MH2_12_ID]);
  });

  test("(d) a 404 is never stored: two lookups, two fetches, both read as not_found", async () => {
    const first = await namedLookup("Zzzz Not A Card").catch((e: unknown) => e);
    const second = await namedLookup("Zzzz Not A Card").catch(
      (e: unknown) => e,
    );
    expect(namedCalls()).toHaveLength(2);
    expect(store.entries.size).toBe(0);
    for (const error of [first, second]) {
      expect(error).toBeInstanceOf(ScryfallApiError);
      expect(classifyLookupError(error)).toBe("not_found");
    }
  });

  test("(e) a 503 then a 200: two fetches, and the 200 is stored", async () => {
    fetchMock.mockImplementationOnce(
      async () => new Response("{}", { status: 503 }),
    );
    await expect(namedLookup("Esper Sentinel")).rejects.toBeInstanceOf(
      ScryfallApiError,
    );
    await namedLookup("Esper Sentinel");
    await namedLookup("Esper Sentinel");
    expect(namedCalls()).toHaveLength(2);
    expect(store.entries.size).toBe(1);
  });

  test("(f) nothing price-bearing is stored or returned; the identity fields are", async () => {
    const card = await namedLookup("Esper Sentinel");
    expect(card).not.toHaveProperty("prices");
    expect(card).toMatchObject({
      id: MH2_12_ID,
      name: "Esper Sentinel",
      prints_search_uri: ESPER_PRINTS_URI,
    });
    const [entry] = [...store.entries.values()];
    expect(JSON.parse(entry.body)).not.toHaveProperty("prices");
    const hit = await namedLookup("Esper Sentinel");
    expect(hit).not.toHaveProperty("prices");
    expect(hit.prints_search_uri).toBe(ESPER_PRINTS_URI);
  });

  test("(g) a store hit never takes a throttle slot; every miss takes one", async () => {
    await namedLookup("Esper Sentinel");
    expect(throttle).toHaveBeenCalledTimes(1);
    await namedLookup("Esper Sentinel");
    await namedLookup("esper sentinel");
    expect(throttle).toHaveBeenCalledTimes(1);
    await namedLookup("Zzzz Not A Card").catch(() => {});
    expect(throttle).toHaveBeenCalledTimes(2);
  });

  test("(k) a cur=cad link with no usable rate: metadata and the page make 0 named calls (critique S71-CACHE-1)", async () => {
    const link = route("Zzqq%20Unknown", { price: "5", cur: "cad" });
    const meta = await generateMetadata(link);
    expect(meta.openGraph?.title).toBe("Price check | Mox Market");
    const tree = await ResultPage(
      route("Zzqq%20Unknown", { price: "5", cur: "cad" }),
    );
    const panel = elementsIn(tree).find((e) => e.type === ResultPanel)!;
    await ResultPanel(panel.props as Parameters<typeof ResultPanel>[0]);
    expect(namedCalls()).toHaveLength(0);
  });

  test("(i) fuzzy hits under a non-canonical spelling are returned but never stored (critique S71-URLSEC-1)", async () => {
    for (const spelling of [
      "esper sentinal",
      "esper sentine",
      "esperr sentinel",
    ]) {
      const card = await namedLookup(spelling);
      expect(card).toMatchObject({ id: MH2_12_ID, name: "Esper Sentinel" });
    }
    expect(namedCalls()).toHaveLength(3);
    expect(store.entries.size).toBe(0);
    // The canonical name, as every shared link carries it, is stored once.
    await namedLookup("Esper Sentinel");
    await namedLookup("Esper Sentinel");
    expect(namedCalls()).toHaveLength(4);
    expect(store.entries.size).toBe(1);
  });

  test("(j) a malformed named result is never stored", async () => {
    fetchMock.mockImplementation(async () => Response.json({ object: "card" }));
    await namedLookup("Esper Sentinel");
    await namedLookup("Esper Sentinel");
    expect(namedCalls()).toHaveLength(2);
    expect(store.entries.size).toBe(0);
  });

  test("(k) a canonical name missing a downstream field is never stored", async () => {
    for (const missing of ["prints_search_uri", "id"] as const) {
      store.entries.clear();
      fetchMock.mockReset();
      const partial: Record<string, unknown> = { ...ESPER };
      delete partial[missing];
      fetchMock.mockImplementation(async () => Response.json(partial));
      const card = await namedLookup("Esper Sentinel");
      expect(card).toMatchObject({ name: "Esper Sentinel" });
      await namedLookup("Esper Sentinel");
      expect(namedCalls()).toHaveLength(2);
      expect(store.entries.size).toBe(0);
    }
    // The complete card is stored under its canonical key.
    store.entries.clear();
    scryfallUp();
    await namedLookup("Esper Sentinel");
    expect(store.entries.size).toBe(1);
  });

  test("(h) keyed by scryfall-named v1, revalidated after an hour", async () => {
    expect(NAMED_LOOKUP_KEY_PARTS).toEqual(["scryfall-named", "v1"]);
    expect(NAMED_LOOKUP_REVALIDATE_SECONDS).toBe(3600);
    expect(store.created).toContainEqual({
      keyParts: ["scryfall-named", "v1"],
      options: { revalidate: 3600 },
    });
    await namedLookup("Esper Sentinel");
    store.now = 3_599_000;
    await namedLookup("Esper Sentinel");
    expect(namedCalls()).toHaveLength(1);
    store.now = 3_600_000;
    await namedLookup("Esper Sentinel");
    expect(namedCalls()).toHaveLength(2);
  });
});
