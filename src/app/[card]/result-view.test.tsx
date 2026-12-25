// ResultView by props (S2.1d9): T11 (AC-2), T13 (AC-3, AC-14), T14 (AC-4),
// T15 (AC-6), T16 (AC-7, AC-14), T20 (AC-11, C1.02) and T25 (AC-17, D2).
// S2.3 adds its T13 (AC-8, AC-10): the selectors in every ok panel. S3.2 T5
// (AC-4; S3.2d9): F3's shock annotation as a ⚠️ beside the confidence chip.
// S3.3 (T15; S3.3d1, S3.3d3): the ⚠️ is decorative and hidden from assistive
// technology; the sentence is a visible line under the reason
// (shock-notice.test.tsx holds the story's own tests).
// S4.1 T4 (AC-4, display half; S4.1d8, S4.1d11): F4's chip row in the card
// heading, after the set line.
import { CurrencyProvider } from "@/components/currency-provider";
import {
  ESPER_SENTINEL_PRINTS,
  MH2_12_ID,
  scryfallCard,
  SLD_2123_ID,
} from "@/lib/__fixtures__/esper-sentinel-prints";
import { CURRENCY_COPY } from "@/lib/copy/currency";
import { RECOMMENDATION_DISCLAIMER, SOURCE_LABEL } from "@/lib/copy/legal";
import { LIST_COPY } from "@/lib/copy/list";
import { SHARE_COPY } from "@/lib/copy/share";
import { usdToCadCents } from "@/lib/currency/convert";
import { formatMoney } from "@/lib/currency/format";
import type {
  Evaluation,
  EvaluationSelection,
} from "@/lib/evaluation/build-evaluation";
import { shockTooltip } from "@/lib/evaluation/shock-tooltip";
import { EMPTY_TILE_VALUE } from "@/lib/evaluation/tiles";
import { LIST_STORAGE_KEY } from "@/lib/list/consts";
import { listEntryOf } from "@/lib/list/entry";
import { offeredFinishes, selectablePrintings } from "@/lib/printings";
import { withCategory } from "@/lib/recommendation/classify";
import { REASON_COPY } from "@/lib/recommendation/copy";
import {
  computeRecommendation,
  computeTieredRecommendation,
  servedRecommendation,
} from "@/lib/recommendation/engine";
import {
  alt,
  classifyFixtureNamed,
  dailyHistory,
  flat,
  s32FixtureNamed,
} from "@/lib/recommendation/fixtures";
import {
  RECOMMENDATION_PARAMS,
  type RecommendationParams,
} from "@/lib/recommendation/params";
import {
  DEFAULT_CARD_CATEGORY,
  type CardCategory,
  type Finish,
  type PriceSnapshot,
} from "@/lib/recommendation/types";
import { UI_COPY } from "@/lib/recommendation/ui-copy";
import { consumerMarkerKey } from "@/lib/submit-marker";
import type { ScryfallCard } from "@/types/scryfall";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { logRequestOf, printingLine, ResultView } from "./result-view";

const router = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
}));
const searchParams = vi.hoisted(() => ({ current: "price=54" }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(searchParams.current),
}));

// S7.1 T10: a pending log (S5.2's provider) never settles here.
vi.mock("./actions", () => ({
  logRecommendation: vi.fn(() => new Promise<never>(() => {})),
}));

beforeEach(() => {
  router.refresh.mockReset();
  router.push.mockReset();
});

const NOW = new Date("2026-10-10T12:00:00.000Z");
const AS_OF = "2026-10-10";
const HOUR = 3_600_000;
const PRINTING = scryfallCard({ id: MH2_12_ID });

interface Options {
  askingPriceCents?: number;
  history?: PriceSnapshot[];
  currentPriceCents?: number | null;
  requestedFinish?: "normal" | "foil";
  appliedFinish?: Finish;
  latestSnapshotAt?: Date | null;
  historyUnavailable?: boolean;
  syncStale?: boolean;
  printing?: ScryfallCard;
  selection?: EvaluationSelection;
  /** Engine params; the served result follows their TIER2_ENABLED (S3.2 ADV TC-2). */
  params?: RecommendationParams;
}

/** An ok evaluation through the real engine. */
function evaluation(
  options: Options = {},
): Extract<Evaluation, { status: "ok" }> {
  const requestedFinish = options.requestedFinish ?? "normal";
  const appliedFinish = options.appliedFinish ?? requestedFinish;
  const history = options.history ?? dailyHistory(AS_OF, Array(30).fill(5917));
  const latestSnapshotAt =
    options.latestSnapshotAt === undefined
      ? new Date(NOW.getTime() - 3 * HOUR)
      : options.latestSnapshotAt;
  const input = {
    askingPriceCents: options.askingPriceCents ?? 5400,
    cardId: MH2_12_ID,
    finish: requestedFinish,
  };
  const market = {
    appliedFinish,
    currentPriceCents:
      options.currentPriceCents === undefined
        ? 5917
        : options.currentPriceCents,
    history,
    asOf: AS_OF,
    source: "scryfall" as const,
    latestSnapshotAt,
  };
  const tiers =
    options.params === undefined
      ? computeTieredRecommendation(input, market)
      : computeTieredRecommendation(input, market, options.params);
  const recommendation =
    options.params === undefined
      ? servedRecommendation(tiers)
      : computeRecommendation(input, market, options.params);
  const printing = options.printing ?? PRINTING;
  return {
    status: "ok",
    printing,
    selection: options.selection ?? {
      options: [
        {
          id: printing.id,
          set: printing.set,
          set_name: printing.set_name,
          collector_number: printing.collector_number,
          finishes: ["normal", "foil"],
        },
      ],
      printingId: printing.id,
      offeredFinishes: ["normal", "foil"],
    },
    requestedFinish,
    appliedFinish,
    recommendation,
    tiers,
    latestSnapshotAt,
    historyUnavailable: options.historyUnavailable ?? false,
    syncStale: options.syncStale ?? false,
    now: NOW,
    priceHistory: { asOf: AS_OF, rows: history },
    askingPriceCents: input.askingPriceCents,
  };
}

const KINDS = {
  buy: { askingPriceCents: 5400 },
  fair: { askingPriceCents: 5900 },
  wait: { askingPriceCents: 6500 },
} as const;

const insufficient = (options: Options = {}) =>
  evaluation({ history: [], latestSnapshotAt: null, ...options });
const unavailable = () =>
  insufficient({ historyUnavailable: true, syncStale: true });

const panelOf = (container: HTMLElement) =>
  container.querySelector<HTMLElement>(".mm-rec-panel")!;

describe("panel by props (T11, AC-2)", () => {
  test.each(Object.entries(KINDS))(
    "%s: one badge with the kind's label and class, the chip, the visible reason",
    (kind, opts) => {
      const e = evaluation(opts);
      expect(e.recommendation.kind).toBe(kind);
      const { container } = render(<ResultView evaluation={e} />);
      const panel = panelOf(container);
      const badges = panel.querySelectorAll(".mm-rec-badge");
      expect(badges).toHaveLength(1);
      expect(badges[0]).toHaveClass(`mm-rec-badge--${kind}`);
      expect(badges[0]).toHaveTextContent(new RegExp(`^${kind}$`, "i"));
      expect(within(panel).getByText("High confidence")).toBeVisible();
      const reason = panel.querySelector(".mm-rec-reason")!;
      expect(reason).toHaveTextContent(e.recommendation.reason);
      expect(reason).not.toHaveAttribute("title");
      expect(panel.querySelector("[title], [role=tooltip]")).toBeNull();
    },
  );

  test("the chip shows each confidence label", () => {
    const medium = evaluation({
      history: dailyHistory(AS_OF, Array(20).fill(5917)),
    });
    expect(medium.recommendation.confidence).toBe("medium");
    render(<ResultView evaluation={medium} />);
    expect(screen.getByText("Medium confidence")).toBeInTheDocument();
    const low = evaluation({
      history: dailyHistory(AS_OF, Array(10).fill(5917)),
    });
    render(<ResultView evaluation={low} />);
    expect(screen.getByText("Low confidence")).toBeInTheDocument();
  });

  test("four tiles render with their labels and formatted values", () => {
    const rising = dailyHistory(
      AS_OF,
      Array.from({ length: 30 }, (_, i) => 5000 + i * 30),
    );
    const { container } = render(
      <ResultView
        evaluation={evaluation({ history: rising, askingPriceCents: 5400 })}
      />,
    );
    const tiles = [...container.querySelectorAll(".mm-rec-tile")];
    expect(
      tiles.map((t) => t.querySelector(".mm-rec-tile-label")?.textContent),
    ).toEqual(["Vs market", "30-day trend", "30-day range", "Volatility"]);
    const values = tiles.map(
      (t) => t.querySelector(".mm-rec-tile-value")?.textContent,
    );
    expect(values[0]).toBe("−8.7%");
    expect(values[1]).toMatch(/^\+\d+\.\d%$/);
    expect(values[2]).toMatch(/^\d+%$/);
    expect(values[3]).toMatch(/^±\d+%$/);
    expect(tiles[0]).toHaveTextContent("Market $59.17");
    expect(tiles[2]).toHaveTextContent("Low $50.00 · High $58.70");
    expect(container.querySelectorAll(".mm-rec-tile-note")).toHaveLength(0);
  });

  test("a null signal under its minimum renders — with the thin data note", () => {
    const thin = evaluation({
      history: dailyHistory(AS_OF, Array(10).fill(5917)),
    });
    expect(thin.recommendation.signals.rangePosition).toBeNull();
    expect(thin.recommendation.signals.volatility30d).toBeNull();
    const { container } = render(<ResultView evaluation={thin} />);
    for (const id of ["range", "volatility"]) {
      const tile = container.querySelector(`[data-tile="${id}"]`)!;
      expect(tile.querySelector(".mm-rec-tile-value")).toHaveTextContent(
        EMPTY_TILE_VALUE,
      );
      expect(tile.querySelector(".mm-rec-tile-note")).toHaveTextContent(
        UI_COPY.thinDataNote,
      );
    }
    expect(
      container.querySelector('[data-tile="trend"] .mm-rec-tile-note'),
    ).toBeNull();
  });

  test("a flat range on a full window renders — alone, without the thin data note (S2.1d9)", () => {
    const flat = evaluation();
    expect(flat.recommendation.signals.snapshotCount30d).toBe(30);
    expect(flat.recommendation.signals.rangePosition).toBeNull();
    const { container } = render(<ResultView evaluation={flat} />);
    const range = container.querySelector('[data-tile="range"]')!;
    expect(range.querySelector(".mm-rec-tile-value")).toHaveTextContent(
      EMPTY_TILE_VALUE,
    );
    expect(range.querySelector(".mm-rec-tile-note")).toBeNull();
  });
});

describe("insufficient data (T13, AC-3, AC-14)", () => {
  test("the dedicated panel: the insufficient sentence verbatim, no badge, chip or tile", () => {
    const { container } = render(<ResultView evaluation={insufficient()} />);
    const panel = panelOf(container);
    expect(panel).toHaveAttribute("data-kind", "insufficient_data");
    expect(panel.querySelector(".mm-rec-reason")?.textContent).toBe(
      REASON_COPY.insufficientData,
    );
    expect(REASON_COPY.insufficientData).toContain("try a different printing");
    expect(
      panel.querySelector(".mm-rec-badge, .mm-rec-chip, .mm-rec-tile"),
    ).toBeNull();
  });

  test("with historyUnavailable the sentence is replaced by the unavailable note", () => {
    const { container } = render(<ResultView evaluation={unavailable()} />);
    const reason = panelOf(container).querySelector(".mm-rec-reason");
    expect(reason?.textContent).toBe(UI_COPY.historyUnavailable);
    expect(container).not.toHaveTextContent(REASON_COPY.insufficientData);
  });
});

describe("error and not-found states (T14, AC-4; S2.1d6)", () => {
  test("the error panel: the error copy and a retry that refreshes once; nothing partial", () => {
    const { container } = render(
      <ResultView evaluation={{ status: "error" }} />,
    );
    expect(screen.getByText(UI_COPY.errorPanel)).toBeInTheDocument();
    const retry = screen.getByRole("button", { name: "Retry" });
    fireEvent.click(retry);
    expect(router.refresh).toHaveBeenCalledOnce();
    for (const selector of [
      ".mm-card-name",
      ".mm-card-image",
      ".mm-rec-badge",
      ".mm-rec-chip",
      ".mm-rec-reason",
      ".mm-rec-tile",
      ".mm-rec-disclaimer",
      ".mm-data-footer",
    ]) {
      expect(container.querySelector(selector), selector).toBeNull();
    }
    expect(container).not.toHaveTextContent(RECOMMENDATION_DISCLAIMER);
  });

  test("not_found renders only the not-found copy (S2.4 AC-7)", () => {
    const { container } = render(
      <ResultView evaluation={{ status: "not_found" }} />,
    );
    expect(container.textContent).toBe(UI_COPY.cardNotFound);
    expect(container.querySelector('[data-status="not_found"]')).not.toBeNull();
  });

  test("ambiguous renders only the pick-a-suggestion copy (S2.4 AC-6)", () => {
    const { container } = render(
      <ResultView evaluation={{ status: "ambiguous" }} />,
    );
    expect(container.textContent).toBe(UI_COPY.ambiguousCard);
    expect(container.querySelector('[data-status="ambiguous"]')).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  test("error renders the error copy and Retry, never a miss string (S2.4 T13, AC-8)", () => {
    const { container } = render(
      <ResultView evaluation={{ status: "error" }} />,
    );
    expect(container).toHaveTextContent(UI_COPY.errorPanel);
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(container).not.toHaveTextContent(UI_COPY.cardNotFound);
    expect(container).not.toHaveTextContent(UI_COPY.ambiguousCard);
    expect(container.querySelector(".mm-lookup-miss")).toBeNull();
  });

  test("invalid renders only the validation copy", () => {
    const { container } = render(
      <ResultView evaluation={{ status: "invalid" }} />,
    );
    expect(container.textContent).toBe(UI_COPY.validationError);
  });
});

describe("the fallback notice (T15, AC-6)", () => {
  test("fallbackNotice with foil requested reads the Foil notice", () => {
    const e = evaluation({ requestedFinish: "foil", appliedFinish: "normal" });
    expect(e.recommendation.signals.fallbackNotice).toBe(true);
    render(<ResultView evaluation={e} />);
    expect(
      screen.getByText(
        "This printing has no Foil price — showing Normal pricing.",
      ),
    ).toBeInTheDocument();
  });

  test("absent without fallbackNotice", () => {
    const { container } = render(<ResultView evaluation={evaluation()} />);
    expect(container.querySelector(".mm-rec-notice")).toBeNull();
    expect(container).not.toHaveTextContent("showing Normal pricing");
  });
});

describe("data footer and banner (T16, AC-7, AC-14)", () => {
  const variants: [string, Evaluation][] = [
    ["buy", evaluation(KINDS.buy)],
    ["fair", evaluation(KINDS.fair)],
    ["wait", evaluation(KINDS.wait)],
    ["insufficient_data", insufficient()],
    ["unavailable", unavailable()],
  ];

  test.each(variants)(
    "%s renders the source label in a div, never a footer element",
    (_kind, e) => {
      const { container } = render(<ResultView evaluation={e} />);
      const footer = container.querySelector(".mm-data-footer")!;
      expect(footer.tagName).toBe("DIV");
      expect(footer.querySelector(".mm-data-source")?.textContent).toBe(
        SOURCE_LABEL,
      );
      expect(container.querySelector("footer")).toBeNull();
    },
  );

  test("3 hours old with 22 window snapshots: the history line, no flag", () => {
    const e = evaluation({
      history: dailyHistory(AS_OF, Array(22).fill(5917)),
      latestSnapshotAt: new Date(NOW.getTime() - 3 * HOUR),
    });
    const { container } = render(<ResultView evaluation={e} />);
    expect(container.querySelector(".mm-data-history")?.textContent).toBe(
      "Price history: 22 snapshots, newest 3 hours ago",
    );
    expect(container.querySelector(".mm-data-stale")).toBeNull();
  });

  test("37 hours old: the history line and the Over 36 hours old flag", () => {
    const e = evaluation({
      latestSnapshotAt: new Date(NOW.getTime() - 37 * HOUR),
    });
    const { container } = render(<ResultView evaluation={e} />);
    expect(container.querySelector(".mm-data-history")).toHaveTextContent(
      "Price history: 30 snapshots, newest 37 hours ago Over 36 hours old",
    );
    expect(container.querySelector(".mm-data-stale")?.textContent).toBe(
      "Over 36 hours old",
    );
  });

  test("exactly 36 hours old: no flag", () => {
    const e = evaluation({
      latestSnapshotAt: new Date(NOW.getTime() - 36 * HOUR),
    });
    const { container } = render(<ResultView evaluation={e} />);
    expect(container.querySelector(".mm-data-stale")).toBeNull();
  });

  test("latestSnapshotAt null: No price history yet for this printing.", () => {
    const { container } = render(<ResultView evaluation={insufficient()} />);
    expect(container.querySelector(".mm-data-history")?.textContent).toBe(
      UI_COPY.noHistory,
    );
  });

  test("latestSnapshotAt null but rows in the window: no no-history line under a computed panel (ADV-7)", () => {
    const e = evaluation({ latestSnapshotAt: null });
    expect(e.recommendation.kind).toBe("buy");
    const { container } = render(<ResultView evaluation={e} />);
    expect(container).not.toHaveTextContent(UI_COPY.noHistory);
    expect(container.querySelector(".mm-data-history")).toBeNull();
  });

  test("the unavailable variant shows no history line: its reason line says why", () => {
    const { container } = render(<ResultView evaluation={unavailable()} />);
    expect(container.querySelector(".mm-data-history")).toBeNull();
    expect(container).not.toHaveTextContent(UI_COPY.noHistory);
  });

  test.each([
    [true, 1],
    [false, 0],
  ])("syncStale %s → %i banner", (syncStale, count) => {
    const { container } = render(
      <ResultView evaluation={evaluation({ syncStale })} />,
    );
    const banners = [...container.querySelectorAll(".mm-stale-banner")];
    expect(banners).toHaveLength(count);
    if (count) expect(banners[0].textContent).toBe(UI_COPY.staleBanner);
  });
});

// S7.1 Deviation 1 (F7, C4 ruling 7 = A): the actions row now sits between
// the reason (and S5.2's Disagree slot) and the disclaimer, so "next
// element" became "the disclaimer follows the reason with only the Disagree
// slot and the actions row between". The snapshot pins the same two nodes.
describe("the disclaimer sits directly below the reason (T20, AC-11, C1.02)", () => {
  const variants: [string, Evaluation][] = [
    ["buy", evaluation(KINDS.buy)],
    ["fair", evaluation(KINDS.fair)],
    ["wait", evaluation(KINDS.wait)],
    ["insufficient_data", insufficient()],
    ["unavailable", unavailable()],
  ];

  test.each(variants)(
    "%s: the disclaimer follows the reason, with only the Disagree slot and the actions row between",
    (_kind, e) => {
      const { container } = render(<ResultView evaluation={e} />);
      const reason = container.querySelector(".mm-rec-reason")!;
      let next = reason.nextElementSibling!;
      while (
        next.hasAttribute("data-disagree-slot") ||
        next.classList.contains("mm-rec-actions")
      ) {
        next = next.nextElementSibling!;
      }
      expect(next).toHaveClass("mm-rec-disclaimer");
      expect(next.textContent).toBe(RECOMMENDATION_DISCLAIMER);
      expect(container.querySelectorAll(".mm-rec-disclaimer")).toHaveLength(1);
    },
  );

  test("inline snapshot of the reason and disclaimer markup per kind", () => {
    const markup = variants.map(([kind, e]) => {
      const { container, unmount } = render(<ResultView evaluation={e} />);
      const reason = container.querySelector(".mm-rec-reason")!;
      const disclaimer = container.querySelector(".mm-rec-disclaimer")!;
      const html = `${kind}: ${reason.outerHTML}${disclaimer.outerHTML}`;
      unmount();
      return html;
    });
    expect(markup).toMatchInlineSnapshot(`
      [
        "buy: <p class="mm-rec-reason">9% below market.</p><p class="mm-rec-disclaimer">Recommendations are automated informational signals derived from third-party price data that updates daily. They are estimates, not personalized financial, investment, or purchasing advice, and accuracy is not guaranteed. You are responsible for your own purchase decisions.</p>",
        "fair: <p class="mm-rec-reason">At market price.</p><p class="mm-rec-disclaimer">Recommendations are automated informational signals derived from third-party price data that updates daily. They are estimates, not personalized financial, investment, or purchasing advice, and accuracy is not guaranteed. You are responsible for your own purchase decisions.</p>",
        "wait: <p class="mm-rec-reason">10% above market.</p><p class="mm-rec-disclaimer">Recommendations are automated informational signals derived from third-party price data that updates daily. They are estimates, not personalized financial, investment, or purchasing advice, and accuracy is not guaranteed. You are responsible for your own purchase decisions.</p>",
        "insufficient_data: <p class="mm-rec-reason">We don't have enough pricing data on this printing to give a recommendation — try a different printing.</p><p class="mm-rec-disclaimer">Recommendations are automated informational signals derived from third-party price data that updates daily. They are estimates, not personalized financial, investment, or purchasing advice, and accuracy is not guaranteed. You are responsible for your own purchase decisions.</p>",
        "unavailable: <p class="mm-rec-reason">Price history temporarily unavailable</p><p class="mm-rec-disclaimer">Recommendations are automated informational signals derived from third-party price data that updates daily. They are estimates, not personalized financial, investment, or purchasing advice, and accuracy is not guaranteed. You are responsible for your own purchase decisions.</p>",
      ]
    `);
  });
});

describe("the card header (T25, AC-17, D2)", () => {
  test("the printing's name, the set line and the normal image with the name as alt", () => {
    const { container } = render(<ResultView evaluation={evaluation()} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Esper Sentinel",
    );
    expect(container.querySelector(".mm-card-set")?.textContent).toBe(
      "Modern Horizons 2 (MH2) · #12",
    );
    const img = screen.getByRole("img", { name: "Esper Sentinel" });
    expect(img).toHaveAttribute("src", PRINTING.image_uris!.normal);
  });

  test("the image sits outside the glass panel with no style or filter class (R3, R4)", () => {
    const { container } = render(<ResultView evaluation={evaluation()} />);
    const img = container.querySelector("img")!;
    expect(img.closest(".mm-rec-panel")).toBeNull();
    expect(img).not.toHaveAttribute("style");
    expect(img.className).toBe("mm-card-image");
    expect(img.parentElement?.getAttribute("style")).toBeNull();
  });

  test("a double-faced card uses its front face", () => {
    const front = "https://cards.scryfall.io/normal/front/dfc.jpg";
    const dfc = scryfallCard({
      id: MH2_12_ID,
      name: "Delver of Secrets // Insectile Aberration",
      image_uris: undefined,
      card_faces: [
        {
          object: "card_face",
          name: "Delver of Secrets",
          mana_cost: "{U}",
          type_line: "Creature",
          image_uris: { ...PRINTING.image_uris!, normal: front },
        },
        {
          object: "card_face",
          name: "Insectile Aberration",
          mana_cost: "",
          type_line: "Creature",
          image_uris: { ...PRINTING.image_uris!, normal: "back.jpg" },
        },
      ],
    });
    render(<ResultView evaluation={evaluation({ printing: dfc })} />);
    // S2.8: the price graph's svg is also an img; the art is named for the card.
    expect(screen.getByRole("img", { name: dfc.name })).toHaveAttribute(
      "src",
      front,
    );
  });

  test("no image URI → no img", () => {
    const bare = scryfallCard({ id: MH2_12_ID, image_uris: undefined });
    const { container } = render(
      <ResultView evaluation={evaluation({ printing: bare })} />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Esper Sentinel",
    );
  });
});

// --- S2.3: the selectors in the panel ---------------------------------------
/** The Esper Sentinel selection as buildEvaluation makes it. */
function esperSelection(printingId = MH2_12_ID): EvaluationSelection {
  const printing = ESPER_SENTINEL_PRINTS.find((p) => p.id === printingId)!;
  return {
    options: selectablePrintings(ESPER_SENTINEL_PRINTS).map((p) => ({
      id: p.id,
      set: p.set,
      set_name: p.set_name,
      collector_number: p.collector_number,
      finishes: offeredFinishes(p),
    })),
    printingId,
    offeredFinishes: offeredFinishes(printing),
  };
}

const printingSelect = () =>
  screen.getByRole("button", {
    name: new RegExp(`^${UI_COPY.printingLabel}`),
  });
const finishSelect = () =>
  screen.getByRole("button", { name: new RegExp(`^${UI_COPY.finishLabel}`) });

describe("the selectors in the panel (T13, AC-8, AC-10)", () => {
  test("an ok evaluation renders both selectors inside .mm-selector-row; option labels are printingLine of each option; the header's set line is the shown option's label", () => {
    const printing = ESPER_SENTINEL_PRINTS.find((p) => p.id === MH2_12_ID)!;
    const selection = esperSelection();
    const { container } = render(
      <ResultView evaluation={evaluation({ printing, selection })} />,
    );
    const row = container.querySelector(".mm-selector-row")!;
    expect(row).not.toBeNull();
    expect(row.contains(printingSelect())).toBe(true);
    expect(row.contains(finishSelect())).toBe(true);
    expect(row.querySelectorAll(".mm-selector")).toHaveLength(2);
    const setLine = container.querySelector(".mm-card-set")!.textContent;
    expect(setLine).toBe("Modern Horizons 2 (MH2) · #12");
    expect(printingSelect()).toHaveTextContent(setLine!);
    printingSelect().focus();
    fireEvent.keyDown(printingSelect(), { key: "ArrowDown" });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(
      selection.options.map(printingLine),
    );
    expect(
      screen
        .getAllByRole("option")
        .filter((o) => o.getAttribute("aria-selected") === "true")
        .map((o) => o.textContent),
    ).toEqual([setLine]);
    expect(finishSelect()).toHaveTextContent("Normal");
  });

  test("the insufficient_data panel renders both selectors (AC-10)", () => {
    const sld = ESPER_SENTINEL_PRINTS.find((p) => p.id === SLD_2123_ID)!;
    const e = insufficient({
      printing: sld,
      selection: esperSelection(SLD_2123_ID),
      currentPriceCents: null,
    });
    expect(e.recommendation.kind).toBe("insufficient_data");
    const { container } = render(<ResultView evaluation={e} />);
    expect(container.querySelector(".mm-rec-panel")).toHaveAttribute(
      "data-kind",
      "insufficient_data",
    );
    expect(printingSelect()).toHaveTextContent(
      "Secret Lair Drop (SLD) · #2123",
    );
    expect(finishSelect()).toHaveTextContent("Normal");
    finishSelect().focus();
    fireEvent.keyDown(finishSelect(), { key: "ArrowDown" });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Foil",
    ]);
  });

  test("foil requested with no foil price: the fallback notice, and FinishSelect still shows Foil (AC-8)", () => {
    const e = evaluation({
      requestedFinish: "foil",
      appliedFinish: "normal",
      selection: esperSelection(),
    });
    expect(e.recommendation.signals.fallbackNotice).toBe(true);
    render(<ResultView evaluation={e} />);
    expect(screen.getByRole("note")).toHaveTextContent("Foil");
    expect(finishSelect()).toHaveTextContent("Foil");
    expect(finishSelect()).not.toHaveTextContent("Normal");
  });

  test.each<[string, Evaluation]>([
    ["error", { status: "error" }],
    ["ambiguous", { status: "ambiguous" }],
    ["not_found", { status: "not_found" }],
    ["invalid", { status: "invalid" }],
  ])("the %s view renders no selector and no listbox button", (_n, e) => {
    const { container } = render(<ResultView evaluation={e} />);
    expect(container.querySelector(".mm-selector-row")).toBeNull();
    expect(container.querySelector(".mm-selector")).toBeNull();
    expect(container.querySelector('[aria-haspopup="listbox"]')).toBeNull();
    expect(screen.queryByRole("button", { name: /^Printing/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Finish/ })).toBeNull();
  });
});

describe("F3's shock annotation (S3.2 T5, AC-4; S3.2d9)", () => {
  /**
   * The ok evaluation for an S3.2 fixture's market: flag off (Tier 1 served)
   * unless params say otherwise.
   */
  const fromFixture = (name: string, params?: RecommendationParams) => {
    const f = s32FixtureNamed(name);
    return evaluation({
      askingPriceCents: f.input.askingPriceCents,
      currentPriceCents: f.market.currentPriceCents,
      history: f.market.history,
      params,
    });
  };

  // ADV TC-2: AC-6 says the annotation renders whatever TIER2_ENABLED says
  // and whatever the confidence. VOL30-STALE8 (+85.7% week) serves Tier 1
  // buy, medium with the flag off and Tier 2 fair, low with it on.
  test.each([
    [
      "flag off: Tier 1 served, buy, medium",
      undefined,
      "Buy",
      "Medium confidence",
    ],
    [
      "flag on: Tier 2 served, fair, low",
      { ...RECOMMENDATION_PARAMS, TIER2_ENABLED: true },
      "Fair",
      "Low confidence",
    ],
  ] as const)(
    "VOL30-STALE8, %s: the icon renders beside the chip, the sentence under the reason",
    (_name, params, badge, chipText) => {
      const e = fromFixture("VOL30-STALE8", params);
      if (params === undefined) {
        expect(e.recommendation).toBe(e.tiers.tier1);
      } else {
        expect(e.recommendation).toStrictEqual(e.tiers.tier2);
      }
      const { container } = render(<ResultView evaluation={e} />);
      expect(container.querySelector(".mm-rec-badge")).toHaveTextContent(badge);
      const chip = container.querySelector(".mm-rec-chip");
      expect(chip).toHaveTextContent(chipText);
      const icon = container.querySelector(".mm-rec-shock");
      expect(icon).not.toBeNull();
      expect(icon).toHaveAttribute("aria-hidden", "true");
      expect(icon).not.toHaveAttribute("title");
      expect(chip?.nextElementSibling).toBe(icon);
      expect(container.querySelector(".mm-rec-shock-note")).toHaveTextContent(
        "Price moved +86% over 7 days.",
      );
    },
  );

  test("SHOCK45: the icon sits beside the confidence chip, hidden from assistive technology", () => {
    const e = fromFixture("SHOCK45");
    expect(e.recommendation).toBe(e.tiers.tier1);
    expect(e.recommendation.signals.shockAnnotation).toStrictEqual({
      detected: true,
      magnitude: 45,
      window: 7,
      spanDays: 7,
    });
    const { container } = render(<ResultView evaluation={e} />);
    const icon = container.querySelector(".mm-rec-shock") as HTMLElement;
    expect(icon).not.toBeNull();
    expect(icon).toHaveAttribute("aria-hidden", "true");
    for (const attr of ["role", "aria-label", "title", "data-tooltip"]) {
      expect(icon).not.toHaveAttribute(attr);
    }
    expect(icon).not.toHaveAttribute("tabindex");
    expect(icon).toHaveTextContent("⚠️");
    const chip = container.querySelector(".mm-rec-chip");
    expect(chip?.nextElementSibling).toBe(icon);
    expect(icon.closest(".mm-rec-head")).not.toBeNull();
    // The verdict is the non-shock one: Fair, at market.
    expect(container.querySelector(".mm-rec-badge")).toHaveTextContent("Fair");
    expect(container.querySelector(".mm-rec-reason")).toHaveTextContent(
      "At market price.",
    );
  });

  test("VOL30: a fall reads with U+2212, rounded: −46%", () => {
    const { container } = render(
      <ResultView evaluation={fromFixture("VOL30")} />,
    );
    expect(container.querySelector(".mm-rec-shock-note")?.textContent).toBe(
      "Price moved \u221246% over 7 days.",
    );
  });

  test("the head gains only the icon; the sentence is the one new line", () => {
    const e = fromFixture("SHOCK45");
    const { container } = render(<ResultView evaluation={e} />);
    const head = container.querySelector(".mm-rec-head") as HTMLElement;
    expect(head.textContent).toBe("FairHigh confidence⚠️");
    const notes = container.querySelectorAll(".mm-rec-shock-note");
    expect(notes).toHaveLength(1);
    expect(notes[0].textContent).toBe(
      shockTooltip(e.recommendation.signals.shockAnnotation!),
    );
  });

  test.each([
    [
      "canonical A",
      () =>
        evaluation({
          askingPriceCents: 7400,
          currentPriceCents: 8150,
          history: dailyHistory(AS_OF, flat(30, 8150)),
        }),
    ],
    [
      "CALM5 (a −9.5% week)",
      () =>
        evaluation({
          askingPriceCents: 7172,
          currentPriceCents: 8150,
          history: dailyHistory(AS_OF, alt(30, 8400, 7600)),
        }),
    ],
    [
      "insufficient_data (6 rows after a +45% step)",
      () => fromFixture("SHOCK-6-rows"),
    ],
  ])("%s renders no icon and no line", (_name, make) => {
    const { container } = render(<ResultView evaluation={make()} />);
    expect(container.querySelector(".mm-rec-shock")).toBeNull();
    expect(container.querySelector(".mm-rec-shock-note")).toBeNull();
    expect(screen.queryByRole("img", { name: /Price moved/ })).toBeNull();
  });
});

describe("F4's chip row (S4.1 T4, AC-4 display half; S4.1d8, S4.1d11)", () => {
  /** An ok evaluation whose tiers and served result carry `category`, as buildEvaluation sets it. */
  function categorized(
    category: CardCategory | null,
    options: Options = {},
  ): Extract<Evaluation, { status: "ok" }> {
    const e = evaluation(options);
    if (category === null) return e;
    const tiers = withCategory(e.tiers, category);
    return { ...e, tiers, recommendation: servedRecommendation(tiers) };
  }
  const chipsIn = (container: HTMLElement) =>
    [...container.querySelectorAll(".mm-category-chip")].map(
      (c) => c.textContent,
    );

  const RESERVED = classifyFixtureNamed("CL-RESERVED").expected;
  const RESERVED_TOOLTIPS = [
    "On the Reserved List as of the last Scryfall fetch",
    "This printing was released before 2003-07-28, the 8th Edition release date",
    "EDHREC rank 1001 to 5000 as of the last Scryfall fetch",
    "Legal in Commander but not in Standard, Pioneer or Modern as of the last Scryfall fetch",
  ];

  test("CL-RESERVED: inside .mm-card-heading after the set line, four chips with their exact tooltips", () => {
    const { container } = render(
      <ResultView evaluation={categorized(RESERVED)} />,
    );
    const heading = container.querySelector(".mm-card-heading")!;
    const row = heading.querySelector(".mm-category-chips")!;
    expect(row).not.toBeNull();
    expect(row.tagName).toBe("UL");
    expect(row.previousElementSibling).toHaveClass("mm-card-set");
    const items = within(row as HTMLElement).getAllByRole("listitem");
    expect(
      items.map((li) => li.querySelector(".mm-category-chip")?.textContent),
    ).toEqual([
      "Reserved List",
      "Vintage-era print",
      "EDH top-5000",
      "Commander-legal",
    ]);
    const chips = [...row.querySelectorAll<HTMLElement>(".mm-category-chip")];
    expect(chips.map((c) => c.getAttribute("title"))).toEqual(
      RESERVED_TOOLTIPS,
    );
    expect(chips.map((c) => c.dataset.tooltip)).toEqual(RESERVED_TOOLTIPS);
    chips.forEach((chip, i) =>
      expect(chip).toHaveAccessibleDescription(RESERVED_TOOLTIPS[i]),
    );
  });

  test("CL-RECENT with edhrec_rank 10: Recent print, EDH top-1000, Competitive-format legal with F4's tooltip", () => {
    const category: CardCategory = {
      ...classifyFixtureNamed("CL-RECENT").expected,
      popularity: "top1000",
    };
    const { container } = render(
      <ResultView evaluation={categorized(category)} />,
    );
    expect(chipsIn(container)).toEqual([
      "Recent print (<6mo)",
      "EDH top-1000",
      "Competitive-format legal",
    ]);
    expect(
      screen.getByText("Competitive-format legal"),
    ).toHaveAccessibleDescription(
      "Legal in Standard, Pioneer or Modern as of the last Scryfall fetch",
    );
  });

  test("CL-DIGITAL: Modern-era print and Digital", () => {
    const { container } = render(
      <ResultView
        evaluation={categorized(classifyFixtureNamed("CL-DIGITAL").expected)}
      />,
    );
    expect(chipsIn(container)).toEqual(["Modern-era print", "Digital"]);
  });

  test.each([
    ["DEFAULT_CARD_CATEGORY", DEFAULT_CARD_CATEGORY],
    ["category null", null],
  ])(
    "%s: no .mm-category-chips element and no chip; the panel renders",
    (_label, category) => {
      const { container } = render(
        <ResultView evaluation={categorized(category)} />,
      );
      expect(container.querySelector(".mm-category-chips")).toBeNull();
      expect(container.querySelector(".mm-category-chip")).toBeNull();
      expect(container.querySelector(".mm-card-heading")).not.toBeNull();
      expect(container.querySelector(".mm-rec-badge")).not.toBeNull();
      expect(container.querySelector('[data-status="error"]')).toBeNull();
    },
  );

  test("an insufficient_data evaluation with CL-RESERVED's category still renders its four chips", () => {
    const e = categorized(RESERVED, { history: [], latestSnapshotAt: null });
    expect(e.recommendation.kind).toBe("insufficient_data");
    const { container } = render(<ResultView evaluation={e} />);
    expect(chipsIn(container)).toEqual([
      "Reserved List",
      "Vintage-era print",
      "EDH top-5000",
      "Commander-legal",
    ]);
  });

  test("the chips change nothing else in the panel: badge, chip and reason are the uncategorized ones", () => {
    const plain = render(<ResultView evaluation={evaluation(KINDS.buy)} />);
    const plainPanel = panelOf(plain.container).outerHTML;
    plain.unmount();
    const { container } = render(
      <ResultView evaluation={categorized(RESERVED, KINDS.buy)} />,
    );
    expect(panelOf(container).outerHTML).toBe(plainPanel);
  });
});

// S2.5 T7, T9 and T12 (AC-6, AC-8, AC-10, AC-11): Result C is the ok panel's
// DOM order, with the price dock last and outside the recommendation panel,
// whose own order is main's. The printing chip's label is built here, on
// the server. Only ok panels (insufficient_data included) carry the dock.
describe("Result C on phones (S2.5 T7, T9, T12)", () => {
  /** True when every element follows the one before it in document order. */
  const inOrder = (elements: (Element | null)[]) =>
    elements.every(
      (el, i) =>
        el !== null &&
        (i === 0 ||
          Boolean(
            elements[i - 1]!.compareDocumentPosition(el) &
            Node.DOCUMENT_POSITION_FOLLOWING,
          )),
    );

  test("the ok panel's order: image, heading (name, printing line, chips), selector row, panel, dock", () => {
    const e = evaluation(KINDS.buy);
    const tiers = withCategory(
      e.tiers,
      classifyFixtureNamed("CL-RESERVED").expected,
    );
    const withChips = {
      ...e,
      tiers,
      recommendation: servedRecommendation(tiers),
    };
    const { container } = render(<ResultView evaluation={withChips} />);
    const result = container.querySelector('.mm-result[data-status="ok"]')!;
    const parts = [
      ".mm-card-image",
      ".mm-card-name",
      ".mm-card-set",
      ".mm-category-chips",
      ".mm-selector-row",
      ".mm-rec-panel",
      ".mm-price-dock",
    ].map((s) => result.querySelector(s));
    expect(inOrder(parts)).toBe(true);
    const dock = result.querySelector(".mm-price-dock")!;
    expect(dock.parentElement).toBe(result);
    expect(result.lastElementChild).toBe(dock);
    expect(result.querySelector(".mm-rec-panel")!.contains(dock)).toBe(false);
  });

  const panelOrder = (e: Evaluation) => {
    const { container } = render(<ResultView evaluation={e} />);
    return [...panelOf(container).children].map(
      (child) => child.className.split(" ")[0],
    );
  };

  // S7.1 (Deviation 1): the actions row joins between reason and disclaimer.
  // S13.1 (S13.1d5): the retailer links block is last, in every panel.
  test("inside the panel: main's order for buy (head, reason, actions, disclaimer, tiles, data footer, retailer links)", () => {
    expect(panelOrder(evaluation(KINDS.buy))).toEqual([
      "mm-rec-head",
      "mm-rec-reason",
      "mm-rec-actions",
      "mm-rec-disclaimer",
      "mm-rec-tiles",
      "mm-data-footer",
      "mm-retailers",
    ]);
  });

  test("inside the panel: wait with the fallback notice keeps the notice after the disclaimer", () => {
    const e = evaluation({
      ...KINDS.wait,
      requestedFinish: "foil",
      appliedFinish: "normal",
    });
    expect(e.recommendation.signals.fallbackNotice).toBe(true);
    expect(panelOrder(e)).toEqual([
      "mm-rec-head",
      "mm-rec-reason",
      "mm-rec-actions",
      "mm-rec-disclaimer",
      "mm-rec-notice",
      "mm-rec-tiles",
      "mm-data-footer",
      "mm-retailers",
    ]);
  });

  test("inside the panel: insufficient_data is reason, actions, disclaimer, data footer, retailer links", () => {
    expect(panelOrder(insufficient())).toEqual([
      "mm-rec-reason",
      "mm-rec-actions",
      "mm-rec-disclaimer",
      "mm-data-footer",
      "mm-retailers",
    ]);
  });

  test.each([
    [MH2_12_ID, "MH2 · #12"],
    [SLD_2123_ID, "SLD · #2123"],
  ])(
    "the printing chip for %s reads %j, from UI_COPY.printingChip",
    (id, chip) => {
      const printing = ESPER_SENTINEL_PRINTS.find((p) => p.id === id)!;
      render(
        <ResultView
          evaluation={evaluation({ printing, selection: esperSelection(id) })}
        />,
      );
      expect(
        printingSelect().querySelector(".mm-selector-value--chip")?.textContent,
      ).toBe(chip);
      expect(chip).toBe(
        UI_COPY.printingChip
          .replace("{SET}", printing.set.toUpperCase())
          .replace("{collector_number}", printing.collector_number),
      );
    },
  );

  test.each<[string, Evaluation]>([
    ["error", { status: "error" }],
    ["invalid", { status: "invalid" }],
    ["ambiguous", { status: "ambiguous" }],
    ["not_found", { status: "not_found" }],
  ])("%s renders no price dock", (_status, e) => {
    const { container } = render(<ResultView evaluation={e} />);
    expect(container.querySelector(".mm-price-dock")).toBeNull();
  });

  test.each<[string, Evaluation]>([
    ["ok", evaluation(KINDS.fair)],
    ["insufficient_data", insufficient()],
  ])("%s renders one price dock", (_status, e) => {
    const { container } = render(<ResultView evaluation={e} />);
    expect(container.querySelectorAll(".mm-price-dock")).toHaveLength(1);
  });
});

// --- S2.11 T7 (AC-1, AC-2, AC-7; S2.11d2): the heading above the grid -------
describe("the heading above the grid (S2.11)", () => {
  /** `e` with CL-RESERVED's category on its tiers and served result. */
  const reserved = (
    e: Extract<Evaluation, { status: "ok" }>,
  ): Extract<Evaluation, { status: "ok" }> => {
    const tiers = withCategory(
      e.tiers,
      classifyFixtureNamed("CL-RESERVED").expected,
    );
    return { ...e, tiers, recommendation: servedRecommendation(tiers) };
  };
  const classesOf = (el: Element) =>
    [...el.children].map((child) => child.className.split(" ")[0]);

  test.each<[string, () => Extract<Evaluation, { status: "ok" }>]>([
    ["buy", () => evaluation(KINDS.buy)],
    ["fair", () => evaluation(KINDS.fair)],
    ["wait", () => evaluation(KINDS.wait)],
    ["insufficient_data", () => insufficient()],
  ])(
    "%s: the grid holds the art, the heading, then the column of selectors and panel",
    (_kind, make) => {
      const e = make();
      const { container } = render(<ResultView evaluation={e} />);
      const grid = container.querySelector(".mm-result-grid")!;
      expect(classesOf(grid)).toEqual([
        "mm-card-art",
        "mm-card-heading",
        "mm-result-main",
      ]);
      const main = grid.querySelector(".mm-result-main")!;
      expect(main.querySelector(".mm-card-heading")).toBeNull();
      // S2.8d14: the price graph is the column's last child.
      expect(classesOf(main)).toEqual([
        "mm-selector-row",
        "mm-rec-panel",
        "mm-price-graph",
      ]);
      expect(main.lastElementChild!.tagName).toBe("SECTION");
      const h1s = container.querySelectorAll("h1");
      expect(h1s).toHaveLength(1);
      expect(h1s[0]).toHaveClass("mm-card-name");
      expect(h1s[0]).toHaveTextContent(e.printing.name);
      expect(h1s[0].parentElement).toHaveClass("mm-card-heading");
    },
  );

  test("CL-RESERVED: the chips are the heading's last child, after the set line", () => {
    const { container } = render(
      <ResultView evaluation={reserved(evaluation(KINDS.buy))} />,
    );
    const heading = container.querySelector(
      ".mm-result-grid > .mm-card-heading",
    )!;
    expect(classesOf(heading)).toEqual([
      "mm-card-name",
      "mm-card-set",
      "mm-category-chips",
    ]);
  });

  test("a printing with no image: the grid holds the heading, then the column", () => {
    const { image_uris: _omitted, ...rest } = PRINTING;
    void _omitted;
    const printing = { ...rest } as ScryfallCard;
    const { container } = render(
      <ResultView evaluation={evaluation({ ...KINDS.buy, printing })} />,
    );
    expect(container.querySelector(".mm-card-art")).toBeNull();
    expect(classesOf(container.querySelector(".mm-result-grid")!)).toEqual([
      "mm-card-heading",
      "mm-result-main",
    ]);
  });

  // S7.1: Share follows the reason. S3.3d3: the shock mark is no longer a
  // tab stop, so Share and Add to list follow Finish directly.
  test("tab order: the four chips, Printing, Finish, then Share and Add to list, then the retailer links (S6.1, S3.3, S13.1)", () => {
    const f = s32FixtureNamed("SHOCK45");
    const e = reserved(
      evaluation({
        askingPriceCents: f.input.askingPriceCents,
        currentPriceCents: f.market.currentPriceCents,
        history: f.market.history,
      }),
    );
    expect(e.recommendation.signals.shockAnnotation).not.toBeNull();
    const { container } = render(<ResultView evaluation={e} />);
    const grid = container.querySelector(".mm-result-grid")!;
    const focusables = [
      ...grid.querySelectorAll<HTMLElement>(
        'a, button, input, [tabindex]:not([tabindex="-1"])',
      ),
    ];
    const printing = printingSelect();
    const where = focusables.map((el) =>
      el.closest(".mm-category-chips")
        ? "chip"
        : el === printing || printing.contains(el)
          ? "printing"
          : el.closest(".mm-rec-shock")
            ? "shock"
            : el.closest(".mm-rec-actions")
              ? el.textContent === LIST_COPY.add
                ? "add"
                : "share"
              : el.closest(".mm-selector-row")
                ? "finish"
                : el.closest(".mm-retailers")
                  ? "retailer"
                  : `other:${el.tagName}.${el.className}`,
    );
    // S13.1: the retailer links come last, after every panel action.
    const retailers = where.filter((w) => w === "retailer").length;
    expect(retailers).toBeGreaterThan(0);
    expect(where.slice(-retailers).every((w) => w === "retailer")).toBe(true);
    where.splice(-retailers);
    focusables.splice(-retailers);
    const chips = where.filter((w) => w === "chip").length;
    expect(chips).toBe(4);
    expect(where.slice(0, 4)).toEqual(["chip", "chip", "chip", "chip"]);
    expect(where[4]).toBe("printing");
    expect(where.slice(-2)).toEqual(["share", "add"]);
    expect(where).not.toContain("shock");
    const finishes = where.slice(5, -2);
    expect(finishes.length).toBeGreaterThan(0);
    expect(finishes.every((w) => w === "finish")).toBe(true);
    // The Finish select, and the phone's finish toggles beside it.
    expect(focusables.slice(5, -2)).toContain(finishSelect());
  });
});

describe("price graph (S2.8)", () => {
  const RISING_ROWS = dailyHistory(
    AS_OF,
    Array.from({ length: 30 }, (_, d) => 5000 + 50 * d),
  );
  const kinds: [
    string,
    (h: PriceSnapshot[]) => Extract<Evaluation, { status: "ok" }>,
  ][] = [
    ["buy", (history) => evaluation({ ...KINDS.buy, history })],
    ["fair", (history) => evaluation({ ...KINDS.fair, history })],
    ["wait", (history) => evaluation({ ...KINDS.wait, history })],
    ["insufficient_data", (history) => insufficient({ history })],
  ];
  const classesOf = (el: Element) =>
    [...el.children].map((child) => child.className.split(" ")[0]);

  test.each(
    kinds.flatMap(([kind, make]) => [
      [`${kind} with RISING`, () => make(RISING_ROWS)] as const,
      [`${kind} with EMPTY`, () => make([])] as const,
    ]),
  )(
    "%s: the graph is the column's last child, after the decision panel",
    (_name, make) => {
      const { container } = render(<ResultView evaluation={make()} />);
      const grid = container.querySelector(".mm-result-grid")!;
      expect(classesOf(grid)).toEqual([
        "mm-card-art",
        "mm-card-heading",
        "mm-result-main",
      ]);
      const main = grid.querySelector(".mm-result-main")!;
      const last = main.lastElementChild!;
      expect(last.tagName).toBe("SECTION");
      expect(last).toHaveClass("mm-price-graph");
      expect(last.previousElementSibling).toHaveClass("mm-rec-panel");
      expect(last.previousElementSibling!.tagName).toBe("SECTION");
      expect(container.querySelectorAll(".mm-price-graph")).toHaveLength(1);
    },
  );

  test("the graph draws the evaluation's own rows and asking price", () => {
    const { container } = render(
      <ResultView
        evaluation={evaluation({ ...KINDS.buy, history: RISING_ROWS })}
      />,
    );
    expect(
      screen.getByRole("img", {
        name: "Price history, Sep 10 to Oct 9: low $50.00, high $64.50, latest $64.50. Your price $54.00.",
      }),
    ).toBeInTheDocument();
    expect(container.querySelector(".mm-price-graph-legend")).toHaveTextContent(
      "Your price $54.00",
    );
  });

  test("a failed read: the graph panel says the history is unavailable", () => {
    const { container } = render(<ResultView evaluation={unavailable()} />);
    expect(container.querySelector(".mm-price-graph-empty")?.textContent).toBe(
      UI_COPY.historyUnavailable,
    );
    expect(container.querySelector(".mm-price-graph svg")).toBeNull();
  });

  test.each<[string, Evaluation]>([
    ["error", { status: "error" }],
    ["invalid", { status: "invalid" }],
    ["ambiguous", { status: "ambiguous" }],
    ["not_found", { status: "not_found" }],
  ])("%s: no graph", (_name, e) => {
    const { container } = render(<ResultView evaluation={e} />);
    expect(container.querySelector(".mm-price-graph")).toBeNull();
  });

  test("with a query, the graph renders inside the logged ok view", () => {
    const e = evaluation({ ...KINDS.buy, history: RISING_ROWS });
    const { container } = render(
      <ResultView
        evaluation={e}
        query={{
          card: e.printing.name,
          askingPriceCents: 5400,
          finish: "normal",
        }}
      />,
    );
    const graph = container.querySelector(".mm-price-graph")!;
    expect(graph).not.toBeNull();
    expect(graph.closest('.mm-result[data-status="ok"]')).not.toBeNull();
  });

  test("a resubmit at a new price moves the asking line and its label (AC-9)", () => {
    const at5400 = evaluation({ ...KINDS.buy, history: RISING_ROWS });
    const { container, rerender } = render(<ResultView evaluation={at5400} />);
    const yOf = () =>
      Number(
        container.querySelector("line.mm-price-graph-ask")!.getAttribute("y1"),
      );
    const before = yOf();
    rerender(
      <ResultView
        evaluation={evaluation({
          askingPriceCents: 6000,
          history: RISING_ROWS,
        })}
      />,
    );
    expect(yOf()).not.toBe(before);
    expect(yOf()).toBeLessThan(before);
    expect(container.querySelector(".mm-price-graph-legend")).toHaveTextContent(
      "Your price $60.00",
    );
  });
});

// --- S2.9 T9 (AC-2, AC-5; S2.9d12): the panel in CAD -----------------------
describe("currency (S2.9)", () => {
  const RATE = { rateE4: 14371, date: "2026-12-11" };
  const RISING_ROWS = dailyHistory(
    AS_OF,
    Array.from({ length: 30 }, (_, d) => 5000 + 50 * d),
  );
  /** A buy at US$54.00 typed as CA$77.60, with RISING and a market of US$81.50. */
  const inCad = () => ({
    ...evaluation({
      askingPriceCents: 5400,
      history: RISING_ROWS,
      currentPriceCents: 8150,
    }),
    currency: {
      price: "cad" as const,
      display: "cad" as const,
      rate: RATE,
      askingAmountCents: 7760,
      rateUnavailable: false,
    },
  });
  const inUsd = () =>
    evaluation({
      askingPriceCents: 5400,
      history: RISING_ROWS,
      currentPriceCents: 8150,
    });
  const tileTexts = (container: HTMLElement) =>
    [...container.querySelectorAll(".mm-rec-tile")].map(
      (t) => t.textContent ?? "",
    );
  const usdToCadText = (text: string) =>
    text.replace(/\$([\d,]+)\.(\d\d)/g, (_m, whole: string, cents: string) =>
      formatMoney(
        usdToCadCents(
          Number(whole.replace(/,/g, "")) * 100 + Number(cents),
          RATE.rateE4,
        ),
        "cad",
      ),
    );

  test("a buy in CAD shows the market as CA$117.12 and every tile converted, percentages identical", () => {
    const cad = render(
      <CurrencyProvider currency="cad" rate={RATE}>
        <ResultView evaluation={inCad()} />
      </CurrencyProvider>,
    );
    expect(cad.container.textContent).toContain("CA$117.12");
    const cadTiles = tileTexts(cad.container);
    cad.unmount();
    const usd = render(<ResultView evaluation={inUsd()} />);
    const usdTiles = tileTexts(usd.container);
    expect(usdTiles.length).toBeGreaterThan(0);
    expect(usdTiles.join(" ")).toContain("$81.50");
    expect(cadTiles).toEqual(usdTiles.map(usdToCadText));
    const percents = (texts: string[]) =>
      texts.join(" ").match(/[+−-]?\d+(?:\.\d+)?%/g) ?? [];
    expect(percents(cadTiles)).toEqual(percents(usdTiles));
  });

  test("the data footer carries the rate note verbatim", () => {
    const { container } = render(
      <CurrencyProvider currency="cad" rate={RATE}>
        <ResultView evaluation={inCad()} />
      </CurrencyProvider>,
    );
    expect(container.querySelector(".mm-data-rate")?.textContent).toBe(
      "CAD amounts are converted from USD at the Bank of Canada daily rate for Dec 11: 1 USD = 1.4371 CAD. Indicative only.",
    );
    const footer = container.querySelector(".mm-data-footer")!;
    expect(footer.firstElementChild).toHaveClass("mm-data-source");
  });

  test("in USD the panel is the pre-S2.9 render: an explicit USD currency changes no byte", () => {
    const bare = render(<ResultView evaluation={inUsd()} />);
    /** React's generated ids differ per render; nothing else may. */
    const html = (el: HTMLElement) =>
      el.innerHTML.replace(/_r_[0-9a-z]+_/g, "_r_");
    const before = html(bare.container);
    bare.unmount();
    const explicit = render(
      <ResultView
        evaluation={{
          ...inUsd(),
          currency: {
            price: "usd",
            display: "usd",
            rate: null,
            askingAmountCents: 5400,
            rateUnavailable: false,
          },
        }}
      />,
    );
    expect(html(explicit.container)).toBe(before);
    expect(explicit.container.querySelector(".mm-data-rate")).toBeNull();
    expect(explicit.container.textContent).not.toContain("CA$");
  });

  test("CAD display with no rate and a USD price: USD amounts and the unavailable line", () => {
    const { container } = render(
      <ResultView
        evaluation={{
          ...inUsd(),
          currency: {
            price: "usd",
            display: "usd",
            rate: null,
            askingAmountCents: 5400,
            rateUnavailable: true,
          },
        }}
      />,
    );
    expect(container.textContent).not.toContain("CA$");
    expect(container.textContent).toContain("$81.50");
    expect(container.querySelector(".mm-data-rate")?.textContent).toBe(
      CURRENCY_COPY.unavailable,
    );
  });

  test("currency_unavailable: one alert with the copy, no result grid", () => {
    const { container } = render(
      <ResultView evaluation={{ status: "currency_unavailable" }} />,
    );
    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent(CURRENCY_COPY.unavailable);
    expect(container.querySelector(".mm-result-grid")).toBeNull();
  });

  test("logRequestOf sends the engine's USD cents: 6958 for a CA$100.00 query", () => {
    const request = logRequestOf(
      {
        card: "Esper Sentinel",
        askingPriceCents: 10000,
        finish: "normal",
        finishFromUrl: false,
        printing: null,
        currency: { price: "cad", display: "cad" },
      },
      { ...evaluation({ askingPriceCents: 6958 }) },
    );
    expect(request.askingPriceCents).toBe(6958);
  });
});

// --- S7.1 T10 (AC-1; S7.1d4): the actions row and its Share button -------
describe("the actions row (S7.1 T10, AC-1)", () => {
  const SHARE_URL = `/Esper%20Sentinel?price=54.00&cur=usd&finish=normal&printing=${MH2_12_ID}`;
  const computed: [string, Extract<Evaluation, { status: "ok" }>][] = [
    ["buy", evaluation(KINDS.buy)],
    ["fair", evaluation(KINDS.fair)],
    ["wait", evaluation(KINDS.wait)],
    ["insufficient_data", insufficient({ askingPriceCents: 5400 })],
    ["unavailable", unavailable()],
  ];
  const classesOf = (panel: HTMLElement) =>
    [...panel.children].map((child) =>
      child.hasAttribute("data-disagree-slot")
        ? "[data-disagree-slot]"
        : child.classList[0],
    );

  test.each(computed)(
    "%s: head, reason, actions, disclaimer in order; Share then Add to list (S6.1 T9)",
    (kind, e) => {
      const { container } = render(<ResultView evaluation={e} />);
      const panel = panelOf(container);
      const order = classesOf(panel);
      const start = order.indexOf("mm-rec-reason");
      expect(order.slice(start, start + 3)).toEqual([
        "mm-rec-reason",
        "mm-rec-actions",
        "mm-rec-disclaimer",
      ]);
      if (kind === "insufficient_data" || kind === "unavailable") {
        expect(start).toBe(0);
      } else {
        expect(order[0]).toBe("mm-rec-head");
        expect(start).toBe(1);
      }
      const rows = panel.querySelectorAll(".mm-rec-actions");
      expect(rows).toHaveLength(1);
      const buttons = within(rows[0] as HTMLElement).getAllByRole("button");
      expect(buttons.map((b) => b.textContent)).toEqual([
        SHARE_COPY.button,
        LIST_COPY.add,
      ]);
      expect(
        screen.getAllByRole("button", { name: SHARE_COPY.button }),
      ).toHaveLength(1);
      // S6.1 T9: exactly two .mm-rec-action children, Share then Add.
      const actions = [...rows[0].children];
      expect(actions).toHaveLength(2);
      expect(actions.every((a) => a.classList.contains("mm-rec-action"))).toBe(
        true,
      );
      expect(actions[1].querySelector("button")).toHaveClass(
        "mm-list-add-button",
      );
    },
  );

  test.each(computed)(
    "%s: Add to list stores listEntryOf of the rendered evaluation (S6.1 T9)",
    (_kind, e) => {
      window.localStorage.clear();
      try {
        render(<ResultView evaluation={e} />);
        fireEvent.click(screen.getByRole("button", { name: LIST_COPY.add }));
        const stored = JSON.parse(
          window.localStorage.getItem(LIST_STORAGE_KEY)!,
        );
        expect(stored.entries).toEqual([listEntryOf(e)]);
      } finally {
        window.localStorage.clear();
      }
    },
  );

  test("with a query, the entry's href is shareHref with the query's card (S6.1 T9)", () => {
    window.localStorage.clear();
    try {
      const e = evaluation(KINDS.buy);
      render(
        <ResultView
          evaluation={e}
          query={{
            card: "esper sentinel",
            askingPriceCents: 5400,
            finish: "normal",
          }}
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: LIST_COPY.add }));
      const stored = JSON.parse(window.localStorage.getItem(LIST_STORAGE_KEY)!);
      expect(stored.entries).toEqual([listEntryOf(e, "esper sentinel")]);
    } finally {
      window.localStorage.clear();
    }
  });

  test("the button's link is shareHref of the rendered evaluation (T4's URL)", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    try {
      render(<ResultView evaluation={evaluation(KINDS.buy)} />);
      fireEvent.click(screen.getByRole("button", { name: SHARE_COPY.button }));
      await screen.findByText(SHARE_COPY.copied);
      expect(writeText).toHaveBeenCalledExactlyOnceWith(
        `${window.location.origin}${SHARE_URL}`,
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test("with a pending log: reason, the Disagree slot, the actions row, the disclaimer", () => {
    const e = evaluation(KINDS.buy);
    window.sessionStorage.setItem(consumerMarkerKey(window.location), "marker");
    try {
      const { container } = render(
        <ResultView
          evaluation={e}
          query={{
            card: "Esper Sentinel",
            askingPriceCents: 5400,
            finish: "normal",
          }}
        />,
      );
      const order = classesOf(panelOf(container));
      const start = order.indexOf("mm-rec-reason");
      expect(order.slice(start, start + 4)).toEqual([
        "mm-rec-reason",
        "[data-disagree-slot]",
        "mm-rec-actions",
        "mm-rec-disclaimer",
      ]);
    } finally {
      window.sessionStorage.clear();
    }
  });

  test.each<[string, Evaluation]>([
    ["error", { status: "error" }],
    ["ambiguous", { status: "ambiguous" }],
    ["not_found", { status: "not_found" }],
    ["currency_unavailable", { status: "currency_unavailable" }],
    ["invalid", { status: "invalid" }],
  ])("%s: no actions row, no Share and no Add to list", (_name, e) => {
    const { container } = render(<ResultView evaluation={e} />);
    expect(container.querySelector(".mm-rec-actions")).toBeNull();
    expect(
      screen.queryByRole("button", { name: SHARE_COPY.button }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: LIST_COPY.add })).toBeNull();
  });
});
