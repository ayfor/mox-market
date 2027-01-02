// S12.1's tool tests: T6 (AC-10, the budget before anything), T7 (AC-3,
// AC-4, parity with buildEvaluation), T9 (AC-3, AC-7, the fixed strings and
// URL), T10 (AC-3, the text block), T11 (AC-3, AC-5, the route's guard), T12
// (the library's schema rejects), T13 (AC-5, non-ok statuses), T14 (AC-9,
// the queue cap and signal), T15 (AC-6, find_printings parity with the
// printings route), T16 (find_printings failures), T19 (AC-8, zero writes
// at run time) and T25 (AC-13, logging). buildEvaluation runs for real with
// injected deps (brief point b); Scryfall is either a double or the real
// client over a stubbed fetch.
import {
  ESPER_PRINTS_PAGE_1,
  ESPER_PRINTS_PAGE_2,
  ESPER_SENTINEL_PRINTS,
  H2R_4_ID,
  MH2_12_ID,
  scryfallCard,
  SLD_2123_ID,
} from "@/lib/__fixtures__/esper-sentinel-prints";
import { CURRENCY_COPY } from "@/lib/copy/currency";
import { RECOMMENDATION_DISCLAIMER, SOURCE_LABEL } from "@/lib/copy/legal";
import {
  buildEvaluation,
  type Evaluation,
  type EvaluationDeps,
  type EvaluationQuery,
} from "@/lib/evaluation/build-evaluation";
import { MCP_MAX_QUEUE_MS } from "@/lib/evaluation/consts";
import { consoleLog } from "@/lib/evaluation/load-market-snapshot";
import { choiceOf } from "@/lib/printing-choices";
import { selectablePrintings } from "@/lib/printings";
import * as scryfall from "@/lib/scryfall";
import { ScryfallApiError } from "@/lib/scryfall";
import { shareHref } from "@/lib/share-href";
import * as throttleModule from "@/lib/throttle";
import { ThrottleBacklogError } from "@/lib/throttle";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GET as printingsRoute } from "../../app/api/cards/printings/route";
import {
  evaluationDepsOf,
  fixtureReader,
  NAMED,
  NOW,
  RATE,
  rateOk,
  verdictNamed,
  VERDICTS,
  type VerdictFixture,
} from "./__fixtures__/verdicts";
import { modernCall, readToolResult } from "./__fixtures__/wire";
import { MCP_SITE_ORIGIN } from "./consts";
import { defaultMcpDeps, type McpDeps } from "./deps";
import { createMcpRoute } from "./route-guard";
import { createMoxMcpHandler } from "./server";
import {
  evaluatePrice,
  findPrintings,
  type ToolAnswer,
  type ToolCallContext,
} from "./tools";

vi.mock("@/lib/throttle", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/throttle")>();
  return { ...actual, throttle: vi.fn(() => Promise.resolve()) };
});
// A recording layer over the real client (T14): every call passes through.
vi.mock("@/lib/scryfall", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/scryfall")>();
  return {
    ...actual,
    getCardByName: vi.fn(actual.getCardByName),
    getAllPrintings: vi.fn(actual.getAllPrintings),
  };
});

// T19 (AC-8): every write path the site has throws if reached.
const writeAttempted = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("write attempted");
  }),
);
vi.mock("@/lib/recommendation-log/log-recommendation", () => ({
  logRecommendationWith: writeAttempted,
  parseLogRequest: writeAttempted,
  defaultLogDeps: {},
}));
vi.mock("@/lib/recommendation-log/write", () => ({
  writeLogRow: writeAttempted,
  defaultLogClient: writeAttempted,
}));
vi.mock("@/lib/recommendation-log/disagree", () => ({
  disagreeWith: writeAttempted,
  runDisagree: writeAttempted,
  defaultDisagreeClient: writeAttempted,
}));
const cookieWrite = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("cookie write attempted");
  }),
);
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    set: cookieWrite,
    delete: cookieWrite,
  }),
}));

const getCardByNameSpy = vi.mocked(scryfall.getCardByName);
const getAllPrintingsSpy = vi.mocked(scryfall.getAllPrintings);
const throttleSpy = vi.mocked(throttleModule.throttle);
const fetchMock = vi.fn<typeof fetch>();
const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
const warnLog = vi.spyOn(console, "warn").mockImplementation(() => {});

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  errorLog.mockClear();
  warnLog.mockClear();
  getCardByNameSpy.mockClear();
  getAllPrintingsSpy.mockClear();
  throttleSpy.mockClear();
  writeAttempted.mockClear();
  cookieWrite.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// --- helpers ----------------------------------------------------------------

/** The page strings the plan pins for each verdict fixture (Test Manifest). */
const EXPECTED: Record<
  string,
  {
    recommendation: string;
    confidence?: string;
    reason: string;
    notices: string[];
  }
> = {
  BUY: {
    recommendation: "buy",
    confidence: "high",
    reason: "9% below market.",
    notices: [],
  },
  FAIR: {
    recommendation: "fair",
    confidence: "high",
    reason: "At market price.",
    notices: [],
  },
  WAIT: {
    recommendation: "wait",
    confidence: "high",
    reason: "10% above market.",
    notices: [],
  },
  INSUFFICIENT: {
    recommendation: "insufficient_data",
    reason:
      "We don't have enough pricing data on this printing to give a recommendation — try a different printing.",
    notices: [],
  },
  "HISTORY-DOWN": {
    recommendation: "insufficient_data",
    reason: "Price history temporarily unavailable",
    notices: [],
  },
  "FOIL-FALLBACK": {
    recommendation: "buy",
    confidence: "high",
    reason: "9% below market.",
    notices: ["This printing has no Foil price — showing Normal pricing."],
  },
  SHOCK: {
    recommendation: "fair",
    confidence: "high",
    reason: "At market price.",
    notices: ["Price moved +45% over 7 days."],
  },
  CAD: {
    recommendation: "buy",
    confidence: "high",
    reason: "9% below market.",
    notices: [],
  },
  "CHOSEN-FOIL-ONLY": {
    recommendation: "buy",
    confidence: "high",
    reason: "10% below market.",
    notices: [],
  },
};

const ERROR_PANEL = "Couldn't reach price data — try again.";
const NOT_FOUND = "Couldn't find that card";
const VALIDATION = "Enter a price from $0.01 to $100,000, like 74.99.";
const RATE_LIMITED =
  "Too many requests to Mox Market right now. Try again in a minute.";

const ctx = (signal = new AbortController().signal): ToolCallContext => ({
  mcpReq: { signal },
});

const allow = () => ({ take: vi.fn(() => true) });

/** Tool deps over a verdict fixture's doubles; `evaluation` records its deps. */
function depsFor(
  fixture: VerdictFixture,
  over: Partial<McpDeps> = {},
): McpDeps & { made: EvaluationDeps[] } {
  const made: EvaluationDeps[] = [];
  const log = over.log ?? vi.fn();
  return {
    enabled: () => true,
    budget: allow(),
    evaluation: vi.fn(() => {
      const deps = evaluationDepsOf(fixture, log);
      made.push(deps);
      return deps;
    }),
    printings: {
      getCardByName: vi.fn(async () => scryfallCard()),
      getAllPrintings: vi.fn(async () => [...ESPER_SENTINEL_PRINTS]),
    },
    log,
    ...over,
    made,
  };
}

/** The query the page builds for the fixture's URL (page.tsx). */
const queryOf = (fixture: VerdictFixture): EvaluationQuery => {
  const cur = fixture.args.currency ?? "usd";
  return {
    card: fixture.args.card,
    askingPriceCents: Math.round(fixture.args.price * 100),
    finish: fixture.args.finish ?? "normal",
    finishFromUrl: fixture.args.finish !== undefined,
    printing: fixture.args.printing ?? null,
    currency: { price: cur, display: cur },
  };
};

const ok = (e: Evaluation) => {
  if (e.status !== "ok") throw new Error(`expected ok, got ${e.status}`);
  return e;
};

function structured<T>(answer: ToolAnswer<T>): T {
  if (answer.isError) {
    throw new Error(`expected ok, got ${answer.content[0].text}`);
  }
  return answer.structuredContent;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const scryfallError = (status: number, type?: string) =>
  json(
    {
      object: "error",
      code: status === 404 ? "not_found" : "x",
      status,
      details: "x",
      ...(type ? { type } : {}),
    },
    status,
  );

/** Scryfall answers the named lookup, then both prints pages (route.test.ts). */
const answerAll = () => {
  fetchMock
    .mockResolvedValueOnce(json(scryfallCard()))
    .mockResolvedValueOnce(json(ESPER_PRINTS_PAGE_1))
    .mockResolvedValueOnce(json(ESPER_PRINTS_PAGE_2));
};

/** Default deps with the real (recorded) Scryfall client and fixture reads. */
function realScryfallDeps(log = vi.fn()): McpDeps {
  return {
    ...defaultMcpDeps,
    budget: allow(),
    evaluation: (limits) => ({
      ...defaultMcpDeps.evaluation(limits),
      reader: fixtureReader(),
      rate: rateOk(),
      now: () => NOW,
      log,
    }),
    log,
  };
}

// --- T6 ------------------------------------------------------------------------

describe("the call budget comes first (T6, AC-10)", () => {
  test("a refusing budget: both tools answer the rate-limited error, nothing else runs", async () => {
    const fixture = verdictNamed("BUY");
    const deps = depsFor(fixture, { budget: { take: vi.fn(() => false) } });
    const evaluateSpy = vi.mocked(deps.evaluation);
    const results = [
      await evaluatePrice(fixture.args, ctx(), deps),
      await findPrintings({ card: "Esper Sentinel" }, ctx(), deps),
    ];
    for (const result of results) {
      expect(result).toEqual({
        isError: true,
        content: [{ type: "text", text: RATE_LIMITED }],
      });
    }
    expect(evaluateSpy).not.toHaveBeenCalled();
    expect(deps.printings.getCardByName).not.toHaveBeenCalled();
    expect(deps.printings.getAllPrintings).not.toHaveBeenCalled();
    expect(deps.log).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(errorLog).not.toHaveBeenCalled();
  });

  test("a budget that allows exactly one: the first call is evaluated, the second refused", async () => {
    const fixture = verdictNamed("BUY");
    let left = 1;
    const deps = depsFor(fixture, {
      budget: { take: vi.fn(() => left-- > 0) },
    });
    const first = await evaluatePrice(fixture.args, ctx(), deps);
    const second = await evaluatePrice(fixture.args, ctx(), deps);
    expect(structured(first).recommendation).toBe("buy");
    expect(second.isError).toBe(true);
    expect(second.content[0].text).toBe(RATE_LIMITED);
    expect(deps.made).toHaveLength(1);
  });

  test("an invalid call still spends a token: the budget is taken before the guard", async () => {
    const take = vi.fn(() => true);
    const deps = depsFor(verdictNamed("BUY"), { budget: { take } });
    await evaluatePrice({ card: "", price: 1 }, ctx(), deps);
    expect(take).toHaveBeenCalledOnce();
  });
});

// --- T7, T9, T10 ---------------------------------------------------------------

describe("evaluate_price matches the page's data path (T7, AC-3, AC-4)", () => {
  test.each(VERDICTS.map((v) => [v.name, v] as const))(
    "%s",
    async (name, fixture) => {
      const deps = depsFor(fixture);
      const answer = await evaluatePrice(fixture.args, ctx(), deps);
      const out = structured(answer);
      const expected = EXPECTED[name];

      // The plan's literals.
      expect(out.recommendation).toBe(expected.recommendation);
      expect(out.confidence).toBe(expected.confidence);
      expect("confidence" in out).toBe(expected.confidence !== undefined);
      expect(out.reason).toBe(expected.reason);
      expect(out.notices).toEqual(expected.notices);

      // buildEvaluation ran with the injected deps (brief point b).
      expect(deps.made).toHaveLength(1);
      expect(deps.made[0].scryfall.getCardByName).toHaveBeenCalledOnce();

      // The same answer buildEvaluation gives the page.
      const evaluation = ok(
        await buildEvaluation(queryOf(fixture), evaluationDepsOf(fixture)),
      );
      const { recommendation: rec } = evaluation;
      expect(out.recommendation).toBe(rec.kind);
      if (rec.kind === "insufficient_data") {
        expect(out.confidence).toBeUndefined();
      } else {
        expect(out.confidence).toBe(rec.confidence);
      }
      expect(out.marketPriceCents).toBe(rec.signals.marketPriceCents);
      expect(out.deltaPct).toBe(rec.signals.deltaPct);
      expect(out.history.snapshotCount).toBe(rec.signals.snapshotCount30d);
      expect(out.askingPriceCents).toBe(evaluation.askingPriceCents);
      expect(out.printing.finish).toBe(evaluation.appliedFinish);
    },
  );

  test("BUY: market 5917, 30 snapshots, newest 2026-10-10; CAD: typed 7760 CAD cents, 5400 USD cents", async () => {
    const buy = structured(
      await evaluatePrice(
        verdictNamed("BUY").args,
        ctx(),
        depsFor(verdictNamed("BUY")),
      ),
    );
    expect(buy.marketPriceCents).toBe(5917);
    expect(buy.history).toEqual({
      snapshotCount: 30,
      newestSnapshotDate: "2026-10-10",
    });
    expect(buy.currency).toBe("usd");
    expect(buy.askingAmountCents).toBe(5400);
    const cad = structured(
      await evaluatePrice(
        verdictNamed("CAD").args,
        ctx(),
        depsFor(verdictNamed("CAD")),
      ),
    );
    expect(cad.currency).toBe("cad");
    expect(cad.askingAmountCents).toBe(7760);
    expect(cad.askingPriceCents).toBe(5400);
  });

  test("a chosen foil-only printing with no finish is evaluated as foil, as the page does (PAR-1)", async () => {
    const fixture = verdictNamed("CHOSEN-FOIL-ONLY");
    const out = structured(
      await evaluatePrice(fixture.args, ctx(), depsFor(fixture)),
    );
    expect(out.printing.id).toBe(SLD_2123_ID);
    expect(out.printing.setCode).toBe("SLD");
    expect(out.printing.finish).toBe("foil");
    expect(out.url).toContain(`finish=foil&printing=${SLD_2123_ID}`);
    const evaluation = ok(
      await buildEvaluation(queryOf(fixture), evaluationDepsOf(fixture)),
    );
    expect(evaluation.printing.id).toBe(SLD_2123_ID);
    expect(evaluation.appliedFinish).toBe("foil");
  });

  test("a chosen non-default printing is the one evaluated (PAR-1)", async () => {
    const out = structured(
      await evaluatePrice(
        { card: "Esper Sentinel", price: 54, printing: H2R_4_ID },
        ctx(),
        depsFor(verdictNamed("BUY")),
      ),
    );
    expect(out.printing.id).toBe(H2R_4_ID);
    expect(out.printing.setCode).toBe("H2R");
    expect(out.printing.finish).toBe("normal");
    expect(out.url).toContain(`printing=${H2R_4_ID}`);
  });

  test("FOIL-FALLBACK evaluates the normal finish", async () => {
    const fixture = verdictNamed("FOIL-FALLBACK");
    const out = structured(
      await evaluatePrice(fixture.args, ctx(), depsFor(fixture)),
    );
    expect(out.printing.finish).toBe("normal");
  });
});

describe("the fixed strings and the result URL (T9, AC-3, AC-7)", () => {
  const BUY_URL = `https://mox-market.vercel.app/Esper%20Sentinel?price=54.00&cur=usd&finish=normal&printing=${MH2_12_ID}`;
  const CAD_URL = `https://mox-market.vercel.app/Esper%20Sentinel?price=77.60&cur=cad&finish=normal&printing=${MH2_12_ID}`;

  test.each(VERDICTS.map((v) => [v.name, v] as const))(
    "%s carries the source label, the disclaimer and the Share link on the live origin",
    async (_name, fixture) => {
      const out = structured(
        await evaluatePrice(fixture.args, ctx(), depsFor(fixture)),
      );
      expect(out.source).toBe(
        "Market price via Scryfall (TCGplayer), updated daily",
      );
      expect(out.source).toBe(SOURCE_LABEL);
      expect(out.disclaimer).toBe(RECOMMENDATION_DISCLAIMER);
      const evaluation = ok(
        await buildEvaluation(queryOf(fixture), evaluationDepsOf(fixture)),
      );
      expect(out.url).toBe(
        MCP_SITE_ORIGIN + shareHref(evaluation, fixture.args.card),
      );
    },
  );

  test("BUY's and CAD's URLs, and BUY's printing", async () => {
    const buy = structured(
      await evaluatePrice(
        verdictNamed("BUY").args,
        ctx(),
        depsFor(verdictNamed("BUY")),
      ),
    );
    expect(buy.url).toBe(BUY_URL);
    expect(buy.printing).toEqual({
      id: MH2_12_ID,
      name: "Esper Sentinel",
      setName: "Modern Horizons 2",
      setCode: "MH2",
      collectorNumber: "12",
      finish: "normal",
    });
    const cad = structured(
      await evaluatePrice(
        verdictNamed("CAD").args,
        ctx(),
        depsFor(verdictNamed("CAD")),
      ),
    );
    expect(cad.url).toBe(CAD_URL);
    expect(MCP_SITE_ORIGIN).toBe("https://mox-market.vercel.app");
  });
});

describe("the text block (T10, AC-3, S12.1d12)", () => {
  const textOf = async (name: string) => {
    const fixture = verdictNamed(name);
    const answer = await evaluatePrice(fixture.args, ctx(), depsFor(fixture));
    expect(answer.content).toHaveLength(1);
    expect(answer.content[0].type).toBe("text");
    return { text: answer.content[0].text, out: structured(answer) };
  };

  test("BUY: headline, reason, market line, source, disclaimer, URL", async () => {
    const { text, out } = await textOf("BUY");
    expect(text).toBe(
      [
        "Buy (High confidence)",
        "9% below market.",
        "Market price: $59.17",
        "Printing: Esper Sentinel, Modern Horizons 2 (MH2) · #12, Normal",
        "Market price via Scryfall (TCGplayer), updated daily",
        RECOMMENDATION_DISCLAIMER,
        out.url,
      ].join("\n"),
    );
  });

  test("INSUFFICIENT: no headline and no market line", async () => {
    const { text, out } = await textOf("INSUFFICIENT");
    expect(text).toBe(
      [
        out.reason,
        "Printing: Esper Sentinel, Modern Horizons 2 (MH2) · #12, Normal",
        SOURCE_LABEL,
        RECOMMENDATION_DISCLAIMER,
        out.url,
      ].join("\n"),
    );
  });

  test("a chosen printing is named in the text, for clients that read only content (P2)", async () => {
    const { text, out } = await textOf("CHOSEN-FOIL-ONLY");
    const line =
      "Printing: Esper Sentinel, Secret Lair Drop (SLD) · #2123, Foil";
    expect(text.split("\n")).toContain(line);
    expect(line).toContain(out.printing.setCode);
    expect(line).toContain(`#${out.printing.collectorNumber}`);
  });

  test("SHOCK and FOIL-FALLBACK: the notice follows the reason", async () => {
    const shock = (await textOf("SHOCK")).text.split("\n");
    expect(shock.slice(0, 3)).toEqual([
      "Fair (High confidence)",
      "At market price.",
      "Price moved +45% over 7 days.",
    ]);
    const foil = (await textOf("FOIL-FALLBACK")).text.split("\n");
    expect(foil.slice(0, 3)).toEqual([
      "Buy (High confidence)",
      "9% below market.",
      "This printing has no Foil price — showing Normal pricing.",
    ]);
  });

  test("CAD: the market line in CAD, through the page's formatter", async () => {
    const { text } = await textOf("CAD");
    expect(text.split("\n")[2]).toBe("Market price: CA$85.03");
    expect(RATE.rateE4).toBe(14371);
  });
});

// --- T11, T12, T13 -------------------------------------------------------------

describe("input through the result route's guard (T11, AC-3, AC-5)", () => {
  const BASE = { card: "Esper Sentinel", price: 54 };

  test.each([
    ["price 0", { ...BASE, price: 0 }, VALIDATION],
    ["price 100000.01", { ...BASE, price: 100000.01 }, VALIDATION],
    ["price 1.005", { ...BASE, price: 1.005 }, VALIDATION],
    ["an empty card", { ...BASE, card: "" }, NOT_FOUND],
    ["a dot card", { ...BASE, card: "." }, NOT_FOUND],
    ["a 142-code-point card", { ...BASE, card: "x".repeat(142) }, NOT_FOUND],
    ["a control character", { ...BASE, card: "a\u0007b" }, NOT_FOUND],
    [
      "a malformed printing",
      { ...BASE, printing: "not-an-id" },
      `${VALIDATION}\nA printing is an id from find_printings.`,
    ],
  ])("%s is refused with nothing called", async (_name, args, text) => {
    const deps = depsFor(verdictNamed("BUY"));
    const answer = await evaluatePrice(args, ctx(), deps);
    expect(answer).toEqual({
      isError: true,
      content: [{ type: "text", text }],
    });
    expect(deps.evaluation).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test.each([
    ["price 0.01", { ...BASE, price: 0.01 }],
    ["price 100000", { ...BASE, price: 100000 }],
    ["a 141-code-point card", { ...BASE, card: "x".repeat(141) }],
    ["an upper-case printing", { ...BASE, printing: MH2_12_ID.toUpperCase() }],
  ])("%s is accepted", async (_name, args) => {
    const deps = depsFor(verdictNamed("BUY"));
    const answer = await evaluatePrice(args, ctx(), deps);
    expect(answer.isError).toBeFalsy();
    expect(deps.made).toHaveLength(1);
  });

  test("an upper-case printing is lower-cased, as the route does", async () => {
    const out = structured(
      await evaluatePrice(
        { ...BASE, printing: MH2_12_ID.toUpperCase() },
        ctx(),
        depsFor(verdictNamed("BUY")),
      ),
    );
    expect(out.printing.id).toBe(MH2_12_ID);
  });
});

describe("schema-level rejects are the library's (T12, AC-3)", () => {
  test.each([
    ["a string price", { card: "Esper Sentinel", price: "74.99" }],
    ["finish etched", { card: "Esper Sentinel", price: 1, finish: "etched" }],
    ["currency eur", { card: "Esper Sentinel", price: 1, currency: "eur" }],
    ["a missing card", { price: 1 }],
  ])(
    "%s: an input-validation error result, nothing spent or called",
    async (_name, args) => {
      const take = vi.fn(() => true);
      const deps = depsFor(verdictNamed("BUY"), { budget: { take } });
      const handler = createMoxMcpHandler(deps);
      const result = await readToolResult(
        await handler(modernCall("evaluate_price", args)),
      );
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toMatch(
        /^Input validation error: Invalid arguments for tool evaluate_price/,
      );
      expect(take).not.toHaveBeenCalled();
      expect(deps.evaluation).not.toHaveBeenCalled();
    },
  );
});

describe("non-ok statuses are error results with the page's string (T13, AC-5)", () => {
  /** BUY's doubles with one change. */
  const withScryfall = (
    getCardByName: EvaluationDeps["scryfall"]["getCardByName"],
    getAllPrintings?: EvaluationDeps["scryfall"]["getAllPrintings"],
    rate?: EvaluationDeps["rate"],
    reader = fixtureReader(),
  ): McpDeps => ({
    ...depsFor(verdictNamed("BUY")),
    evaluation: () => ({
      scryfall: {
        getCardByName,
        getAllPrintings:
          getAllPrintings ?? (async () => [...ESPER_SENTINEL_PRINTS]),
      },
      reader,
      now: () => NOW,
      log: vi.fn(),
      ...(rate ? { rate } : {}),
    }),
  });

  test.each([
    [
      "ambiguous",
      { card: "Esper", price: 54 },
      withScryfall(async () => {
        throw new ScryfallApiError(404, "not_found", "x", "ambiguous");
      }),
      "Pick from the suggestions\nGive the card's exact name.",
    ],
    [
      "not_found",
      { card: "Zzzz", price: 54 },
      withScryfall(async () => {
        throw new ScryfallApiError(404, "not_found", "x");
      }),
      NOT_FOUND,
    ],
    [
      "invalid (CAD cents whose USD cents fall below the range)",
      { card: "Esper Sentinel", price: 0.01, currency: "cad" as const },
      withScryfall(
        async () => NAMED,
        undefined,
        async () => ({ status: "ok", rateE4: 30_000, date: "2026-10-09" }),
      ),
      VALIDATION,
    ],
    [
      "currency_unavailable",
      { card: "Esper Sentinel", price: 77.6, currency: "cad" as const },
      withScryfall(
        async () => NAMED,
        undefined,
        async () => ({ status: "unavailable", why: "missing" }),
      ),
      CURRENCY_COPY.unavailable,
    ],
    [
      "error (the named lookup answers 500)",
      { card: "Esper Sentinel", price: 54 },
      withScryfall(async () => {
        throw new ScryfallApiError(500, "x", "x");
      }),
      ERROR_PANEL,
    ],
    [
      "error (the prints call rejects)",
      { card: "Esper Sentinel", price: 54 },
      withScryfall(
        async () => NAMED,
        async () => {
          throw new TypeError("fetch failed");
        },
      ),
      ERROR_PANEL,
    ],
  ])("%s", async (_name, args, deps, text) => {
    const answer = await evaluatePrice(args, ctx(), deps);
    expect(answer).toEqual({
      isError: true,
      content: [{ type: "text", text }],
    });
    expect("structuredContent" in answer).toBe(false);
  });

  test("an unexpected throw is the error panel, logged once as mcp_tool_failed (S12.1d13)", async () => {
    const log = vi.fn();
    const deps: McpDeps = {
      ...depsFor(verdictNamed("BUY")),
      evaluation: () => {
        throw new RangeError("boom");
      },
      log,
    };
    const answer = await evaluatePrice(
      { card: "Esper Sentinel", price: 54 },
      ctx(),
      deps,
    );
    expect(answer).toEqual({
      isError: true,
      content: [{ type: "text", text: ERROR_PANEL }],
    });
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "mcp_tool_failed",
      expect.any(RangeError),
    );
  });
});

// --- T14 -------------------------------------------------------------------------

describe("the queue cap and the abort signal reach scryfall.ts (T14, AC-9)", () => {
  beforeEach(() => {
    getCardByNameSpy.mockImplementation(async () => NAMED);
    getAllPrintingsSpy.mockImplementation(async () => [
      ...ESPER_SENTINEL_PRINTS,
    ]);
  });
  afterEach(async () => {
    const actual =
      await vi.importActual<typeof import("@/lib/scryfall")>("@/lib/scryfall");
    getCardByNameSpy.mockImplementation(actual.getCardByName);
    getAllPrintingsSpy.mockImplementation(actual.getAllPrintings);
  });

  test("MCP_MAX_QUEUE_MS is 1000", () => {
    expect(MCP_MAX_QUEUE_MS).toBe(1_000);
  });

  test("evaluate_price: a fuzzy lookup and the prints, each with the cap and a signal", async () => {
    const answer = await evaluatePrice(
      { card: "Esper Sentinel", price: 54 },
      ctx(),
      realScryfallDeps(),
    );
    expect(structured(answer).recommendation).toBe("buy");
    expect(getCardByNameSpy).toHaveBeenCalledExactlyOnceWith(
      "Esper Sentinel",
      true,
      { maxQueueMs: 1_000, signal: expect.any(AbortSignal) },
    );
    expect(getAllPrintingsSpy).toHaveBeenCalledExactlyOnceWith(NAMED, {
      maxQueueMs: 1_000,
      signal: expect.any(AbortSignal),
    });
  });

  test("find_printings: an exact lookup and the prints, with the same limits", async () => {
    getCardByNameSpy.mockImplementation(async () => scryfallCard());
    await findPrintings({ card: "Esper Sentinel" }, ctx(), realScryfallDeps());
    expect(getCardByNameSpy).toHaveBeenCalledExactlyOnceWith(
      "Esper Sentinel",
      false,
      { maxQueueMs: 1_000, signal: expect.any(AbortSignal) },
    );
    expect(getAllPrintingsSpy).toHaveBeenCalledExactlyOnceWith(scryfallCard(), {
      maxQueueMs: 1_000,
      signal: expect.any(AbortSignal),
    });
  });

  test.each([
    ["the HTTP request's", "http"],
    ["the MCP request's", "mcp"],
  ])(
    "aborting %s controller aborts the signal Scryfall gets",
    async (_name, which) => {
      const controller = new AbortController();
      const context: ToolCallContext =
        which === "http"
          ? {
              mcpReq: { signal: new AbortController().signal },
              http: {
                req: new Request("http://localhost/api/mcp", {
                  signal: controller.signal,
                }),
              },
            }
          : { mcpReq: { signal: controller.signal } };
      await evaluatePrice(
        { card: "Esper Sentinel", price: 54 },
        context,
        realScryfallDeps(),
      );
      const { signal } = getCardByNameSpy.mock.calls[0][2]!;
      expect(signal!.aborted).toBe(false);
      controller.abort();
      expect(signal!.aborted).toBe(true);
    },
  );

  test("a full throttle queue (ThrottleBacklogError) is the upstream error result", async () => {
    const actual =
      await vi.importActual<typeof import("@/lib/scryfall")>("@/lib/scryfall");
    getCardByNameSpy.mockImplementation(actual.getCardByName);
    throttleSpy.mockRejectedValueOnce(new ThrottleBacklogError(2_000));
    const log = vi.fn();
    const answer = await evaluatePrice(
      { card: "Esper Sentinel", price: 54 },
      ctx(),
      realScryfallDeps(log),
    );
    expect(answer).toEqual({
      isError: true,
      content: [{ type: "text", text: ERROR_PANEL }],
    });
    expect(throttleSpy).toHaveBeenCalledWith(
      expect.objectContaining({ maxWaitMs: 1_000 }),
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "scryfall_failed",
      expect.any(ThrottleBacklogError),
    );
  });
});

// --- T15, T16 --------------------------------------------------------------------

describe("find_printings matches GET /api/cards/printings (T15, AC-6)", () => {
  test("the same list and order, no prices or images, one line per printing", async () => {
    answerAll();
    const answer = await findPrintings(
      { card: "Esper Sentinel" },
      ctx(),
      realScryfallDeps(),
    );
    const { printings } = structured(answer);

    answerAll();
    const response = await printingsRoute(
      new Request("http://localhost/api/cards/printings?name=Esper%20Sentinel"),
    );
    const { data } = (await response.json()) as { data: unknown[] };
    expect(printings).toStrictEqual(data);
    expect(printings).toStrictEqual(
      selectablePrintings(ESPER_SENTINEL_PRINTS).map(choiceOf),
    );
    for (const choice of printings) {
      expect(Object.keys(choice).sort()).toEqual([
        "collectorNumber",
        "id",
        "label",
        "setCode",
        "setName",
      ]);
    }
    expect(JSON.stringify(printings)).not.toMatch(/prices|image_uris|usd/);
    // selectablePrintings' order, as the route's (Deviation 8: the plan
    // named mh2 #12 first; the route's own first entry is Secret Lair).
    expect(printings[0].label).toBe("Secret Lair Drop (SLD) · #2123");
    expect(printings.map((p) => p.label)).toContain(
      "Modern Horizons 2 (MH2) · #12",
    );
    expect(answer.content).toHaveLength(1);
    expect(answer.content[0].text).toBe(
      printings.map((p) => `${p.label}: ${p.id}`).join("\n"),
    );
  });
});

describe("find_printings failures (T16, AC-5, AC-6, AC-13)", () => {
  const run = (card = "Esper Sentinel", signal?: AbortSignal) =>
    findPrintings({ card }, ctx(signal), realScryfallDeps(vi.fn()));
  const runLogged = (card = "Esper Sentinel", signal?: AbortSignal) =>
    findPrintings({ card }, ctx(signal), {
      ...realScryfallDeps(),
      log: consoleLog,
    });

  test("Scryfall's own 404 is the miss string, not logged", async () => {
    fetchMock.mockResolvedValueOnce(scryfallError(404));
    const answer = await runLogged("Zzzz");
    expect(answer).toEqual({
      isError: true,
      content: [{ type: "text", text: NOT_FOUND }],
    });
    expect(errorLog).not.toHaveBeenCalled();
  });

  test.each([
    [
      "a 500",
      () => fetchMock.mockResolvedValueOnce(scryfallError(500)),
      // consoleLog adds the error body's safe code, "x" here.
      "ScryfallApiError [x]",
    ],
    [
      "a malformed page",
      () =>
        fetchMock
          .mockResolvedValueOnce(json(scryfallCard()))
          .mockResolvedValueOnce(json({ object: "list", has_more: false })),
      "Error",
    ],
  ])(
    "%s is the error panel, logged once",
    async (_name, arrange, errorName) => {
      arrange();
      const answer = await runLogged();
      expect(answer).toEqual({
        isError: true,
        content: [{ type: "text", text: ERROR_PANEL }],
      });
      expect(errorLog).toHaveBeenCalledExactlyOnceWith(
        `[evaluation] mcp_printings_failed: ${errorName}`,
      );
    },
  );

  test("an aborted fetch is the error panel, logged once", async () => {
    const controller = new AbortController();
    controller.abort();
    const answer = await runLogged("Esper Sentinel", controller.signal);
    expect(answer.content[0].text).toBe(ERROR_PANEL);
    expect(errorLog).toHaveBeenCalledOnce();
    expect(String(errorLog.mock.calls[0][0])).toMatch(
      /^\[evaluation\] mcp_printings_failed: /,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("an invalid card is the miss string with no fetch", async () => {
    const answer = await run("..");
    expect(answer.content[0].text).toBe(NOT_FOUND);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// --- T19 -------------------------------------------------------------------------

describe("zero writes at run time (T19, AC-8)", () => {
  /** A reader that throws on anything but its three read members. */
  const guardedReader = <T extends object>(inner: T): T =>
    new Proxy(inner, {
      get(target, property) {
        if (
          typeof property === "symbol" ||
          property === "then" ||
          property === "getPriceHistory" ||
          property === "getHistoryFreshness" ||
          property === "isWarm"
        ) {
          return Reflect.get(target, property);
        }
        throw new Error(`write attempted: reader.${String(property)}`);
      },
    });

  test("every verdict, every error status and both find_printings outcomes complete without a write or a cookie", async () => {
    const route = (deps: McpDeps) => createMcpRoute(deps);
    const responses: Response[] = [];

    for (const fixture of VERDICTS) {
      const deps = depsFor(fixture);
      const guarded: McpDeps = {
        ...deps,
        evaluation: (limits) => {
          const made = deps.evaluation(limits);
          return { ...made, reader: guardedReader(made.reader) };
        },
      };
      const response = await route(guarded)(
        modernCall("evaluate_price", fixture.args),
      );
      responses.push(response);
      const result = await readToolResult(response.clone());
      expect(result.isError, fixture.name).toBeFalsy();
    }

    const failing: [string, Record<string, unknown>, McpDeps][] = [
      [
        "error",
        { card: "Esper Sentinel", price: 54 },
        {
          ...depsFor(verdictNamed("BUY")),
          evaluation: () => ({
            ...evaluationDepsOf(verdictNamed("BUY")),
            scryfall: {
              getCardByName: async () => {
                throw new ScryfallApiError(500, "x", "x");
              },
              getAllPrintings: async () => [],
            },
          }),
        },
      ],
      [
        "currency_unavailable",
        { card: "Esper Sentinel", price: 1, currency: "cad" },
        {
          ...depsFor(verdictNamed("BUY")),
          evaluation: () => ({
            ...evaluationDepsOf(verdictNamed("BUY")),
            rate: async () => ({ status: "unavailable", why: "missing" }),
          }),
        },
      ],
      [
        "invalid",
        { card: "Esper Sentinel", price: 0 },
        depsFor(verdictNamed("BUY")),
      ],
    ];
    for (const [, args, deps] of failing) {
      responses.push(await route(deps)(modernCall("evaluate_price", args)));
    }

    const printingsDeps = depsFor(verdictNamed("BUY"));
    responses.push(
      await route(printingsDeps)(
        modernCall("find_printings", { card: "Esper Sentinel" }),
      ),
    );
    responses.push(
      await route({
        ...printingsDeps,
        printings: {
          getCardByName: async () => {
            throw new ScryfallApiError(404, "not_found", "x");
          },
          getAllPrintings: async () => [],
        },
      })(modernCall("find_printings", { card: "Zzzz" })),
    );

    for (const response of responses) {
      expect(response.status).toBe(200);
      expect(response.headers.get("set-cookie")).toBeNull();
    }
    expect(writeAttempted).not.toHaveBeenCalled();
    expect(cookieWrite).not.toHaveBeenCalled();
  });
});

// --- T25 -------------------------------------------------------------------------

describe("logging (T25, AC-13)", () => {
  const LINE =
    /^\[(evaluation|printings)\] [a-z_]+: [A-Za-z]+( \[[A-Za-z0-9_ ]+\])?$/;
  const FORBIDDEN = [
    "Esper",
    "Sentinel",
    "54",
    "77.6",
    "7760",
    "127.0.0.1",
    "s12-1-agent/9.9",
    "secret-header-value",
  ];

  /** One call through the whole route, with identifying headers, logging for real. */
  async function call(
    deps: McpDeps,
    tool: string,
    args: Record<string, unknown>,
  ): Promise<string[]> {
    errorLog.mockClear();
    const route = createMcpRoute({ ...deps, log: consoleLog });
    await route(
      modernCall(tool, args, {
        headers: {
          "User-Agent": "s12-1-agent/9.9",
          "X-Forwarded-For": "127.0.0.1",
          "X-Secret": "secret-header-value",
        },
      }),
    );
    return [...errorLog.mock.calls, ...warnLog.mock.calls].map((c) =>
      c.map(String).join(" "),
    );
  }

  const withEvaluation = (
    make: (base: EvaluationDeps) => EvaluationDeps,
  ): McpDeps => {
    const base = depsFor(verdictNamed("BUY"));
    return {
      ...base,
      evaluation: () => make(evaluationDepsOf(verdictNamed("BUY"), consoleLog)),
    };
  };

  test("ok calls and refusals write nothing", async () => {
    for (const fixture of VERDICTS.filter((v) => v.name !== "HISTORY-DOWN")) {
      const deps = depsFor(fixture, { log: consoleLog });
      const lines = await call(
        {
          ...deps,
          evaluation: () => evaluationDepsOf(fixture, consoleLog),
        },
        "evaluate_price",
        fixture.args,
      );
      expect(lines, fixture.name).toEqual([]);
    }
    const refusing = depsFor(verdictNamed("BUY"), {
      budget: { take: () => false },
    });
    expect(
      await call(refusing, "evaluate_price", {
        card: "Esper Sentinel",
        price: 54,
      }),
    ).toEqual([]);
    expect(
      await call(depsFor(verdictNamed("BUY")), "evaluate_price", {
        card: "Esper Sentinel",
        price: 0,
      }),
    ).toEqual([]);
  });

  test.each([
    [
      "the history read fails",
      () =>
        withEvaluation((base) => ({
          ...base,
          reader: verdictNamed("HISTORY-DOWN").reader(),
        })),
      "evaluate_price",
      { card: "Esper Sentinel", price: 54 },
    ],
    [
      "Scryfall fails",
      () =>
        withEvaluation((base) => ({
          ...base,
          scryfall: {
            getCardByName: async () => {
              throw new ScryfallApiError(500, "x", "Esper Sentinel 54");
            },
            getAllPrintings: async () => [],
          },
        })),
      "evaluate_price",
      { card: "Esper Sentinel", price: 54 },
    ],
    [
      "CAD Scryfall fails",
      () =>
        withEvaluation((base) => ({
          ...base,
          rate: rateOk(),
          scryfall: {
            getCardByName: async () => {
              throw new TypeError("fetch failed for Esper Sentinel");
            },
            getAllPrintings: async () => [],
          },
        })),
      "evaluate_price",
      { card: "Esper Sentinel", price: 77.6, currency: "cad" },
    ],
    [
      "the printings lookup fails",
      () => ({
        ...depsFor(verdictNamed("BUY")),
        printings: {
          getCardByName: async () => {
            throw new ScryfallApiError(503, "x", "Esper Sentinel");
          },
          getAllPrintings: async () => [],
        },
      }),
      "find_printings",
      { card: "Esper Sentinel" },
    ],
  ])("%s: exactly one safe line", async (_name, make, tool, args) => {
    const lines = await call(make(), tool, args);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(LINE);
    for (const word of FORBIDDEN) expect(lines[0]).not.toContain(word);
  });
});
