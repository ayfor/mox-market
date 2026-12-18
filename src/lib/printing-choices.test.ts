// S12.1 T17 (AC-6; Deviation 2): the printings lookup moved out of GET
// /api/cards/printings so find_printings shares it. Same classification as
// the route had: Scryfall's own 404 is not_found; a 404 Scryfall did not
// send, and every other failure, is upstream with the stage that failed.
import {
  ESPER_SENTINEL_PRINTS,
  scryfallCard,
} from "@/lib/__fixtures__/esper-sentinel-prints";
import { selectablePrintings } from "@/lib/printings";
import { ScryfallApiError, type RequestLimits } from "@/lib/scryfall";
import { describe, expect, test, vi } from "vitest";
import {
  choiceOf,
  loadPrintingChoices,
  type PrintingsClient,
} from "./printing-choices";

const LIMITS: RequestLimits = {
  maxQueueMs: 1_000,
  signal: new AbortController().signal,
};

function client(over: Partial<PrintingsClient> = {}) {
  return {
    getCardByName: vi.fn(over.getCardByName ?? (async () => scryfallCard())),
    getAllPrintings: vi.fn(
      over.getAllPrintings ?? (async () => [...ESPER_SENTINEL_PRINTS]),
    ),
  };
}

describe("loadPrintingChoices (T17)", () => {
  test("ok: selectablePrintings' list and order as choices, limits on both calls", async () => {
    const c = client();
    const result = await loadPrintingChoices("Esper Sentinel", LIMITS, c);
    expect(result).toEqual({
      status: "ok",
      data: selectablePrintings(ESPER_SENTINEL_PRINTS).map(choiceOf),
    });
    expect(c.getCardByName).toHaveBeenCalledExactlyOnceWith(
      "Esper Sentinel",
      false,
      LIMITS,
    );
    expect(c.getAllPrintings).toHaveBeenCalledExactlyOnceWith(
      scryfallCard(),
      LIMITS,
    );
  });

  test("choiceOf: id, set name, upper-case set code, number and the printing line", () => {
    expect(choiceOf(scryfallCard({ id: "x" }))).toStrictEqual({
      id: "x",
      setName: "Modern Horizons 2",
      setCode: "MH2",
      collectorNumber: "12",
      label: "Modern Horizons 2 (MH2) · #12",
    });
  });

  test.each([
    ["not_found", new ScryfallApiError(404, "not_found", "x")],
    ["ambiguous", new ScryfallApiError(404, "not_found", "x", "ambiguous")],
  ])(
    "Scryfall's own 404 (%s) is not_found, no prints call",
    async (_n, error) => {
      const c = client({
        getCardByName: async () => {
          throw error;
        },
      });
      expect(await loadPrintingChoices("x", LIMITS, c)).toEqual({
        status: "not_found",
      });
      expect(c.getAllPrintings).not.toHaveBeenCalled();
    },
  );

  test.each([
    ["a 404 Scryfall did not send", new ScryfallApiError(404, "unknown", "x")],
    ["a 503", new ScryfallApiError(503, "x", "x")],
    ["a network failure", new TypeError("fetch failed")],
  ])("%s on the lookup is upstream at lookup_failed", async (_n, error) => {
    const c = client({
      getCardByName: async () => {
        throw error;
      },
    });
    expect(await loadPrintingChoices("x", LIMITS, c)).toEqual({
      status: "upstream",
      stage: "lookup_failed",
      error,
    });
  });

  test.each([
    ["a rejected page", async () => Promise.reject(new TypeError("boom"))],
    ["a non-array", async () => ({}) as never],
    ["a null entry", async () => [null] as never],
  ])(
    "%s on the prints is upstream at printings_failed",
    async (_n, getAllPrintings) => {
      const result = await loadPrintingChoices(
        "x",
        LIMITS,
        client({ getAllPrintings }),
      );
      expect(result).toMatchObject({
        status: "upstream",
        stage: "printings_failed",
      });
    },
  );
});
