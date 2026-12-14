// S7.1 T4 (AC-2; S7.1d1 to S7.1d3) and T5's unit half (AC-3): the Share
// link, from evaluations built by buildEvaluation with fixture deps
// (Scryfall stubbed, the empty history reader, a fixed rate), and its round
// trip through the result route's parser for either viewer preference.
import {
  ESPER_SENTINEL_PRINTS,
  MH2_12_ID,
  scryfallCard,
  SLD_2123_ID,
} from "@/lib/__fixtures__/esper-sentinel-prints";
import {
  buildEvaluation,
  type Evaluation,
  type EvaluationDeps,
  type EvaluationQuery,
} from "@/lib/evaluation/build-evaluation";
import { emptyHistoryReader } from "@/lib/evaluation/history-reader";
import { parseResultParams } from "@/lib/evaluation/result-params";
import type { ScryfallCard } from "@/types/scryfall";
import { describe, expect, test, vi } from "vitest";
import { shareHref } from "./share-href";

const RATE = { rateE4: 13700, date: "2026-12-12" } as const;
const NOW = new Date("2026-12-12T12:00:00.000Z");
const ESPER = scryfallCard({ id: MH2_12_ID, name: "Esper Sentinel" });

function deps(
  named: ScryfallCard = ESPER,
  prints: readonly ScryfallCard[] = ESPER_SENTINEL_PRINTS,
): EvaluationDeps {
  return {
    scryfall: {
      getCardByName: vi.fn(async () => named),
      getAllPrintings: vi.fn(async () => [...prints]),
    },
    reader: emptyHistoryReader,
    now: () => NOW,
    log: vi.fn(),
    rate: async () => ({ status: "ok", ...RATE }),
  };
}

async function built(
  query: EvaluationQuery,
  d: EvaluationDeps = deps(),
): Promise<Extract<Evaluation, { status: "ok" }>> {
  const e = await buildEvaluation(query, d);
  if (e.status !== "ok") throw new Error(`expected ok, got ${e.status}`);
  return e;
}

/** An href split as Next hands it over: the encoded segment and the query. */
function split(href: string) {
  const url = new URL(href, "https://x.test");
  const search: Record<string, string> = {};
  for (const [key, value] of url.searchParams) search[key] = value;
  return { segment: url.pathname.slice(1), search };
}

const USD_QUERY: EvaluationQuery = {
  card: "Esper Sentinel",
  askingPriceCents: 7499,
  finish: "normal",
  finishFromUrl: false,
  printing: null,
};
const CAD_QUERY: EvaluationQuery = {
  ...USD_QUERY,
  askingPriceCents: 10000,
  currency: { price: "cad", display: "cad" },
};
const USD_URL = `/Esper%20Sentinel?price=74.99&cur=usd&finish=normal&printing=${MH2_12_ID}`;
const CAD_URL = `/Esper%20Sentinel?price=100.00&cur=cad&finish=normal&printing=${MH2_12_ID}`;

describe("shareHref (S7.1 T4, AC-2)", () => {
  test("(a) a USD check opened without printing= carries the resolved printing, the finish and cur=usd", async () => {
    const e = await built(USD_QUERY);
    expect(shareHref(e, USD_QUERY.card)).toBe(USD_URL);
  });

  test("(b) a CAD check carries the typed CAD amount and cur=cad, never the USD amount", async () => {
    const e = await built(CAD_QUERY);
    expect(e.askingPriceCents).not.toBe(10000);
    expect(shareHref(e, CAD_QUERY.card)).toBe(CAD_URL);
  });

  test("(c) a USD price displayed in CAD (the preference) still shares cur=usd and price=74.99", async () => {
    const e = await built({
      ...USD_QUERY,
      currency: { price: "usd", display: "cad" },
    });
    expect(e.currency?.display).toBe("cad");
    expect(shareHref(e, USD_QUERY.card)).toBe(USD_URL);
  });

  test("(d) a fuzzy-typed name shares the resolved name as the path", async () => {
    const query = { ...USD_QUERY, card: "esper sentinal" };
    const e = await built(query);
    expect(shareHref(e, query.card)).toBe(USD_URL);
  });

  test("(e) a foil-only printing with no finish in the URL shares the evaluated finish, foil", async () => {
    const e = await built({ ...USD_QUERY, printing: SLD_2123_ID });
    expect(e.requestedFinish).toBe("foil");
    expect(shareHref(e, USD_QUERY.card)).toBe(
      `/Esper%20Sentinel?price=74.99&cur=usd&finish=foil&printing=${SLD_2123_ID}`,
    );
  });

  test("(f) foil on MH2 #12 with no foil price keeps finish=foil, so the recipient gets the same fallback", async () => {
    const prints = ESPER_SENTINEL_PRINTS.map((p) =>
      p.id === MH2_12_ID
        ? { ...p, prices: { ...p.prices, usd_foil: null } }
        : p,
    );
    const e = await built(
      {
        ...USD_QUERY,
        finish: "foil",
        finishFromUrl: true,
        printing: MH2_12_ID,
      },
      deps(ESPER, prints),
    );
    // C1.21: foil was asked, normal is applied (the fallback).
    expect(e.requestedFinish).toBe("foil");
    expect(e.appliedFinish).toBe("normal");
    expect(shareHref(e, USD_QUERY.card)).toBe(
      `/Esper%20Sentinel?price=74.99&cur=usd&finish=foil&printing=${MH2_12_ID}`,
    );
  });

  test("(g) a double-faced name round-trips to the same card, cents, currency, finish and printing", async () => {
    const id = "6e2a5f9b-1c3d-4e5f-8a7b-9c0d1e2f3a4b";
    const delver = scryfallCard({
      id,
      name: "Delver of Secrets // Insectile Aberration",
      set: "isd",
      set_name: "Innistrad",
      collector_number: "51",
    });
    const query = { ...USD_QUERY, card: "delver of secrets" };
    const e = await built(query, deps(delver, [delver]));
    const href = shareHref(e, query.card);
    const { segment, search } = split(href);
    const parsed = parseResultParams(segment, search, null);
    expect(parsed).toMatchObject({
      kind: "ok",
      card: "Delver of Secrets // Insectile Aberration",
      askingPriceCents: 7499,
      priceCurrency: "usd",
      finish: "normal",
      printing: id,
    });
  });

  test("a resolved name that fails the route's guard falls back to the typed name", async () => {
    const long = scryfallCard({ id: MH2_12_ID, name: "x".repeat(200) });
    const e = await built(USD_QUERY, deps(long, [long]));
    expect(shareHref(e, "Esper Sentinel")).toMatch(/^\/Esper%20Sentinel\?/);
  });
});

describe("the share link round trip (S7.1 T5, AC-3)", () => {
  test.each([
    ["usd", USD_QUERY, 7499],
    ["cad", CAD_QUERY, 10000],
  ] as const)(
    "a %s link opens in its own currency for a USD or CAD preference",
    async (cur, query, cents) => {
      const { segment, search } = split(shareHref(await built(query)));
      for (const preference of ["usd", "cad"] as const) {
        expect(parseResultParams(segment, search, preference)).toMatchObject({
          kind: "ok",
          askingPriceCents: cents,
          priceCurrency: cur,
          displayCurrency: cur,
          curFromUrl: true,
          finishFromUrl: true,
          printing: MH2_12_ID,
        });
      }
    },
  );
});
