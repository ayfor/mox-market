// T17 (AC-8; S2.1d10): submitting above a result swaps the previous panel
// for the skeleton in the same render, and the new panel replaces it when
// the navigation settles. The retry button shares the transition. S2.3's
// T15 (AC-12, AC-5): a selector switch does the same, and the skeleton keeps
// both selector slots in the selector row, and the stale banner the last
// panel showed (ADV-1).
import { EntryForm } from "@/components/entry-form";
import { ResultNavigationProvider } from "@/components/result-navigation";
import { SelectionControls } from "@/components/selection-controls";
import {
  MH2_12_ID,
  MH2_328_ID,
  scryfallCard,
} from "@/lib/__fixtures__/esper-sentinel-prints";
import { LOADING_LABEL } from "@/lib/copy/result-labels";
import type { Evaluation } from "@/lib/evaluation/build-evaluation";
import { withCategory } from "@/lib/recommendation/classify";
import {
  computeTieredRecommendation,
  servedRecommendation,
} from "@/lib/recommendation/engine";
import { classifyFixtureNamed } from "@/lib/recommendation/fixtures";
import { UI_COPY } from "@/lib/recommendation/ui-copy";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Suspense, use } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { PanelSkeleton } from "./panel-skeleton";
import { ResultSlot, SlotSkeleton } from "./result-slot";
import { ResultView } from "./result-view";
import { RetryButton } from "./retry-button";

const router = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams("price=54.00"),
}));

beforeEach(() => {
  router.push.mockReset();
  router.refresh.mockReset();
});

/** A navigation that stays pending until `settle` is called. */
function pendingNavigation() {
  let settle: () => void = () => {};
  const promise = new Promise<void>((resolve) => (settle = resolve));
  return { promise, settle: () => act(async () => settle()) };
}

/** A buy panel stand-in, as ResultView renders it. */
const BuyPanel = ({ reason }: { reason: string }) => (
  <section className="mm-rec-panel" data-kind="buy">
    <span className="mm-rec-badge mm-rec-badge--buy">Buy</span>
    <p className="mm-rec-reason">{reason}</p>
    <ul className="mm-rec-tiles">
      <li className="mm-rec-tile" />
    </ul>
  </section>
);

function Page({ paramsKey, reason }: { paramsKey: string; reason: string }) {
  return (
    <ResultNavigationProvider>
      <EntryForm initialCard="Esper Sentinel" initialPrice="54.00" />
      <ResultSlot>
        <Suspense key={paramsKey} fallback={<PanelSkeleton />}>
          <BuyPanel reason={reason} />
        </Suspense>
      </ResultSlot>
    </ResultNavigationProvider>
  );
}

const skeleton = () => screen.queryByRole("status", { name: LOADING_LABEL });

/** S2.7 T9: each selector slot holds exactly one indicator, and nothing else in the skeleton does. */
function expectIndicatorsInSlots(shown: HTMLElement) {
  const slots = shown.querySelectorAll('[data-skeleton-part="selector"]');
  expect(slots).toHaveLength(2);
  for (const slot of slots) {
    const inside = slot.querySelectorAll("[data-loading-indicator]");
    expect(inside).toHaveLength(1);
    expect(slot.children).toHaveLength(1);
    expect(inside[0]).toHaveAttribute("aria-hidden", "true");
  }
  expect(shown.querySelectorAll("[data-loading-indicator]")).toHaveLength(2);
}

describe("pending state (T17, AC-8)", () => {
  test("submit swaps the previous panel for the skeleton in the same render", async () => {
    const nav = pendingNavigation();
    router.push.mockImplementation(() => nav.promise);
    const { container, rerender } = render(
      <Page paramsKey="Esper Sentinel|5400|normal" reason="9% below market." />,
    );
    expect(screen.getByText("9% below market.")).toBeInTheDocument();
    expect(skeleton()).toBeNull();

    fireEvent.change(screen.getByRole("textbox", { name: "Your price" }), {
      target: { value: "65.00" },
    });
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });

    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      "/Esper%20Sentinel?price=65.00",
    );
    const shown = skeleton();
    expect(shown).not.toBeNull();
    expect(shown).toHaveAttribute("aria-busy", "true");
    expect(
      shown!.querySelectorAll('[data-skeleton-part="badge"]'),
    ).toHaveLength(1);
    expect(shown!.querySelectorAll('[data-skeleton-part="tile"]')).toHaveLength(
      4,
    );
    expect(
      shown!.querySelectorAll('[data-skeleton-part="selector"]'),
    ).toHaveLength(2);
    expect(screen.queryByText("9% below market.")).toBeNull();
    expect(container.querySelector(".mm-rec-badge")).toBeNull();
    expect(
      container.querySelector(".mm-rec-tile:not(.mm-skeleton-tile)"),
    ).toBeNull();

    await nav.settle();
    rerender(
      <Page
        paramsKey="Esper Sentinel|6500|normal"
        reason="10% above market."
      />,
    );
    expect(skeleton()).toBeNull();
    expect(screen.getByText("10% above market.")).toBeInTheDocument();
    expect(screen.queryByText("9% below market.")).toBeNull();
  });

  test("retry refreshes once inside the shared transition, showing the skeleton", async () => {
    const nav = pendingNavigation();
    router.refresh.mockImplementation(() => nav.promise);
    render(
      <ResultNavigationProvider>
        <ResultSlot>
          <div role="alert">
            <RetryButton />
          </div>
        </ResultSlot>
      </ResultNavigationProvider>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    });
    expect(router.refresh).toHaveBeenCalledOnce();
    expect(skeleton()).not.toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    await nav.settle();
    expect(skeleton()).toBeNull();
    expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
  });

  test("the skeleton has the panel's frame: image, heading, selector row, panel and tiles", () => {
    const { container } = render(<PanelSkeleton />);
    for (const selector of [
      ".mm-result-grid",
      ".mm-card-art",
      ".mm-card-heading",
      ".mm-selector-row",
      ".mm-rec-panel",
      ".mm-rec-tiles",
    ]) {
      expect(container.querySelector(selector), selector).not.toBeNull();
    }
    // S2.11 T8 (S2.11d2): the heading is a grid item between the art and the
    // column, as in the landed panel.
    const grid = container.querySelector(".mm-result-grid")!;
    const classes = (el: Element) =>
      [...el.children].map((child) => child.className.split(" ")[0]);
    expect(classes(grid)).toEqual([
      "mm-card-art",
      "mm-card-heading",
      "mm-result-main",
    ]);
    expect(
      [...grid.querySelector(".mm-card-heading")!.children].map((child) =>
        child.getAttribute("data-skeleton-part"),
      ),
    ).toEqual(["title", "set", "chips"]);
    // S2.8d14: the graph placeholder is the column's last child.
    expect(classes(grid.querySelector(".mm-result-main")!)).toEqual([
      "mm-selector-row",
      "mm-rec-panel",
      "mm-price-graph",
    ]);
  });
});

describe("submits while a result loads (ADV-8)", () => {
  /** page.tsx's shape: the form is not keyed, its initial values follow the URL. */
  function UrlPage({ price, paramsKey }: { price: string; paramsKey: string }) {
    return (
      <ResultNavigationProvider>
        <EntryForm initialCard="Esper Sentinel" initialPrice={price} />
        <ResultSlot>
          <Suspense key={paramsKey} fallback={<PanelSkeleton />}>
            <BuyPanel reason={paramsKey} />
          </Suspense>
        </ResultSlot>
      </ResultNavigationProvider>
    );
  }

  const priceField = () => screen.getByRole("textbox", { name: "Your price" });
  const evaluate = () => screen.getByRole("button", { name: "Evaluate" });
  const setPrice = (value: string) =>
    fireEvent.change(priceField(), { target: { value } });
  const submitForm = (container: HTMLElement) =>
    act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });

  test("a different query while pending supersedes it; Evaluate is aria-busy meanwhile", async () => {
    // Settled at the end: React 19 entangles every async transition with a
    // pending one, so a push left unresolved would keep later tests pending.
    const navs: ReturnType<typeof pendingNavigation>[] = [];
    router.push.mockImplementation(() => {
      const nav = pendingNavigation();
      navs.push(nav);
      return nav.promise;
    });
    const { container } = render(<UrlPage price="54.00" paramsKey="a" />);
    expect(evaluate()).not.toHaveAttribute("aria-busy");
    setPrice("65.00");
    await submitForm(container);
    expect(evaluate()).toHaveAttribute("aria-busy", "true");
    setPrice("70.00");
    await submitForm(container);
    expect(router.push.mock.calls.map(([href]) => href)).toEqual([
      "/Esper%20Sentinel?price=65.00",
      "/Esper%20Sentinel?price=70.00",
    ]);
    for (const nav of navs) await nav.settle();
  });

  test("an edit typed while the result loads survives the navigation landing", async () => {
    const nav = pendingNavigation();
    router.push.mockImplementation(() => nav.promise);
    const { container, rerender } = render(
      <UrlPage price="54.00" paramsKey="a" />,
    );
    setPrice("65.00");
    await submitForm(container);
    setPrice("70.00");
    await nav.settle();
    rerender(<UrlPage price="65.00" paramsKey="b" />);
    expect(priceField()).toHaveValue("70.00");
    expect(router.push).toHaveBeenCalledOnce();
  });

  test("unedited fields follow the URL: the submitted query, then back", async () => {
    const nav = pendingNavigation();
    router.push.mockImplementation(() => nav.promise);
    const { container, rerender } = render(
      <UrlPage price="54.00" paramsKey="a" />,
    );
    setPrice("$65");
    await submitForm(container);
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      "/Esper%20Sentinel?price=65",
    );
    await nav.settle();
    rerender(<UrlPage price="65" paramsKey="b" />);
    expect(priceField()).toHaveValue("65");
    rerender(<UrlPage price="54.00" paramsKey="a" />);
    expect(priceField()).toHaveValue("54.00");
  });
});

describe("a selector switch (T15, AC-5, AC-12)", () => {
  test("a pending switch shows the skeleton at once, two selector slots in .mm-selector-row; the previous panel and selectors are gone", async () => {
    const nav = pendingNavigation();
    router.push.mockImplementation(() => nav.promise);
    const { container } = render(
      <ResultNavigationProvider>
        <ResultSlot>
          <Suspense key="a" fallback={<PanelSkeleton />}>
            <div className="mm-result">
              <SelectionControls
                options={[
                  { id: "x", label: "Set X (X) · #1", finishes: ["normal"] },
                  { id: "y", label: "Set Y (Y) · #2", finishes: ["foil"] },
                ]}
                printingId="x"
                printingLabel="Set X (X) · #1"
                finish="normal"
                offeredFinishes={["normal"]}
              />
              <BuyPanel reason="9% below market." />
            </div>
          </Suspense>
        </ResultSlot>
      </ResultNavigationProvider>,
    );
    expect(container.querySelectorAll(".mm-selector")).toHaveLength(2);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Printing/ }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("option", { name: "Set Y (Y) · #2" }));
    });
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      "?price=54.00&finish=foil&printing=y",
      { scroll: false },
    );
    const shown = skeleton();
    expect(shown).not.toBeNull();
    const row = shown!.querySelector(".mm-selector-row")!;
    expect(
      row.querySelectorAll('[data-skeleton-part="selector"]'),
    ).toHaveLength(2);
    expect(row.children).toHaveLength(2);
    expect(screen.queryByText("9% below market.")).toBeNull();
    expect(container.querySelector(".mm-selector")).toBeNull();
    expect(container.querySelector('[aria-haspopup="listbox"]')).toBeNull();
    await nav.settle();
  });

  test("a pending switch's selector slots carry the loading indicator (S2.7)", async () => {
    const nav = pendingNavigation();
    router.push.mockImplementation(() => nav.promise);
    const { container } = render(
      <ResultNavigationProvider>
        <ResultSlot>
          <Suspense key="a" fallback={<PanelSkeleton />}>
            <div className="mm-result">
              <SelectionControls
                options={[
                  { id: "x", label: "Set X (X) · #1", finishes: ["normal"] },
                  { id: "y", label: "Set Y (Y) · #2", finishes: ["foil"] },
                ]}
                printingId="x"
                printingLabel="Set X (X) · #1"
                finish="normal"
                offeredFinishes={["normal"]}
              />
              <BuyPanel reason="9% below market." />
            </div>
          </Suspense>
        </ResultSlot>
      </ResultNavigationProvider>,
    );
    expect(container.querySelectorAll("[data-loading-indicator]")).toHaveLength(
      0,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Printing/ }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("option", { name: "Set Y (Y) · #2" }));
    });
    const shown = skeleton()!;
    expectIndicatorsInSlots(shown);
    // The skeleton keeps its status and is the only aria-busy in the slot.
    expect(shown).toHaveAttribute("role", "status");
    expect(shown).toHaveAttribute("aria-busy", "true");
    expect(shown).toHaveAttribute("aria-label", LOADING_LABEL);
    const slot = container.querySelector(".mm-result-slot")!;
    expect([...slot.querySelectorAll("[aria-busy]")]).toEqual([shown]);
    await nav.settle();
    expect(skeleton()).toBeNull();
    expect(container.querySelectorAll("[data-loading-indicator]")).toHaveLength(
      0,
    );
  });

  test("SlotSkeleton (the Suspense fallback) carries the same two indicators (S2.7)", () => {
    render(<SlotPage paramsKey="a" streaming />);
    const shown = skeleton()!;
    expectIndicatorsInSlots(shown);
    expect(shown).toHaveAttribute("aria-busy", "true");
    expect(shown).toHaveAttribute("aria-label", LOADING_LABEL);
  });

  // Critique S27-RACE-1: on a slow switch the pending skeleton hands over to
  // the keyed Suspense's fallback when the route shell commits, a new
  // element whose indicators would restart the 300 ms reveal and blink off.
  // The fallback resumes them instead: their reveal and spin count from the
  // moment the switch started.
  test("a switch's Suspense fallback resumes the pending skeleton's indicators, not restarting their reveal (S27-RACE-1)", async () => {
    let now = 1_000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
    try {
      const nav = pendingNavigation();
      router.push.mockImplementation(() => nav.promise);
      const { rerender } = render(
        <SlotPage paramsKey="a" evaluation={okEvaluation(false)} />,
      );
      await switchToFoil();
      const pending = skeleton()!;
      for (const indicator of pending.querySelectorAll(
        "[data-loading-indicator]",
      )) {
        expect(indicator).not.toHaveClass("mm-loading-indicator--resumed");
      }
      // The shell lands 400 ms later with the panel still streaming.
      now += 400;
      rerender(<SlotPage paramsKey="b" streaming />);
      await nav.settle();
      const fallback = skeleton()!;
      expect(fallback).not.toBe(pending);
      expectIndicatorsInSlots(fallback);
      for (const indicator of fallback.querySelectorAll<HTMLElement>(
        "[data-loading-indicator]",
      )) {
        expect(indicator).toHaveClass(
          "mm-loading-indicator mm-loading-indicator--resumed",
        );
        expect(
          indicator.style.getPropertyValue("--loading-indicator-elapsed"),
        ).toBe("400ms");
      }
    } finally {
      clock.mockRestore();
    }
  });

  test("a first load's Suspense fallback starts its reveal afresh (S27-RACE-1)", () => {
    render(<SlotPage paramsKey="a" streaming />);
    for (const indicator of skeleton()!.querySelectorAll<HTMLElement>(
      "[data-loading-indicator]",
    )) {
      expect(indicator.className).toBe("mm-loading-indicator");
      expect(indicator.getAttribute("style")).toBeNull();
    }
  });

  test("a Back's Suspense fallback after a settled switch starts its reveal afresh (S27-RACE-1)", async () => {
    const plain = () => {
      for (const indicator of skeleton()!.querySelectorAll<HTMLElement>(
        "[data-loading-indicator]",
      )) {
        expect(indicator.className).toBe("mm-loading-indicator");
        expect(indicator.getAttribute("style")).toBeNull();
      }
    };
    // A switch that settled on a panel, then a Back while the next streams.
    const nav = pendingNavigation();
    router.push.mockImplementation(() => nav.promise);
    const { rerender } = render(
      <SlotPage paramsKey="b" evaluation={okEvaluation(false)} />,
    );
    await switchToFoil();
    rerender(<SlotPage paramsKey="c" evaluation={okEvaluation(false)} />);
    await nav.settle();
    expect(skeleton()).toBeNull();
    rerender(<SlotPage paramsKey="d" streaming />);
    plain();
  });

  // Critique S27-COV-1 (AC-6): a switch whose navigation ends without a new
  // route tree (Next abandons it, or turns a failed RSC fetch into a full
  // document load) ends the transition; the skeleton and its indicators go
  // and the panel the user switched from is back.
  test("a switch that ends without a new panel clears the skeleton and both indicators (S27-COV-1)", async () => {
    const nav = pendingNavigation();
    router.push.mockImplementation(() => nav.promise);
    const { container } = render(
      <SlotPage paramsKey="a" evaluation={okEvaluation(false)} />,
    );
    await switchToFoil();
    expectIndicatorsInSlots(skeleton()!);
    await nav.settle();
    expect(skeleton()).toBeNull();
    expect(container.querySelectorAll("[data-loading-indicator]")).toHaveLength(
      0,
    );
    expect(
      container.querySelector('.mm-result[data-status="ok"]'),
    ).not.toBeNull();
  });

  test("the skeleton's selector slots are the row's only children, each a .mm-skeleton-selector", () => {
    const { container } = render(<PanelSkeleton />);
    const rows = container.querySelectorAll(".mm-selector-row");
    expect(rows).toHaveLength(1);
    const slots = [...rows[0].children];
    expect(slots).toHaveLength(2);
    for (const slot of slots) {
      expect(slot).toHaveClass("mm-skeleton-block", "mm-skeleton-selector");
      expect(slot).toHaveAttribute("data-skeleton-part", "selector");
    }
  });
});

// --- S2.3 ADV-1: the stale banner survives a switch ------------------------
const NOW = new Date("2026-10-10T12:00:00.000Z");
const MH2_12 = scryfallCard({ id: MH2_12_ID });
const MH2_328 = scryfallCard({ id: MH2_328_ID, collector_number: "328" });

/** An ok insufficient_data evaluation of mh2 #12, as buildEvaluation returns it. */
function okEvaluation(
  syncStale: boolean,
): Extract<Evaluation, { status: "ok" }> {
  const tiers = computeTieredRecommendation(
    { askingPriceCents: 5400, cardId: MH2_12_ID, finish: "normal" },
    {
      appliedFinish: "normal",
      currentPriceCents: 5917,
      history: [],
      asOf: "2026-10-10",
      source: "scryfall",
      latestSnapshotAt: null,
    },
  );
  const recommendation = servedRecommendation(tiers);
  const option = (p: typeof MH2_12) => ({
    id: p.id,
    set: p.set,
    set_name: p.set_name,
    collector_number: p.collector_number,
    finishes: ["normal", "foil"] as const,
  });
  return {
    status: "ok",
    printing: MH2_12,
    selection: {
      options: [option(MH2_12), option(MH2_328)],
      printingId: MH2_12_ID,
      offeredFinishes: ["normal", "foil"],
    },
    requestedFinish: "normal",
    appliedFinish: "normal",
    recommendation,
    tiers,
    latestSnapshotAt: null,
    historyUnavailable: false,
    syncStale,
    now: NOW,
    priceHistory: { asOf: "2026-10-10", rows: [] },
    askingPriceCents: 5400,
  };
}

/** A panel that never resolves, so the keyed Suspense shows its fallback. */
const NEVER = new Promise<never>(() => {});
function Streaming(): null {
  use(NEVER);
  return null;
}

/** page.tsx's slot: the real ResultView in a keyed Suspense whose fallback is SlotSkeleton. */
function SlotPage({
  paramsKey,
  evaluation,
  streaming = false,
}: {
  paramsKey: string;
  evaluation?: Evaluation;
  streaming?: boolean;
}) {
  return (
    <ResultNavigationProvider>
      <ResultSlot>
        <Suspense key={paramsKey} fallback={<SlotSkeleton />}>
          {streaming ? <Streaming /> : <ResultView evaluation={evaluation!} />}
        </Suspense>
      </ResultSlot>
    </ResultNavigationProvider>
  );
}

/** The class names of what sits above the result grid, in order. */
const aboveGrid = (root: Element) => {
  const grid = root.querySelector(":scope > .mm-result-grid");
  expect(grid).not.toBeNull();
  const above: string[] = [];
  for (
    let el = grid!.previousElementSibling;
    el;
    el = el.previousElementSibling
  )
    above.unshift(el.className);
  return above;
};

/** Commits Finish → Foil on the settled panel. */
async function switchToFoil() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /^Finish/ }));
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("option", { name: "Foil" }));
  });
}

describe("the stale banner across a switch (ADV-1, AC-12)", () => {
  test("PanelSkeleton keeps the banner only when asked, the same element and text, aria-hidden, before the grid", () => {
    const { container, rerender } = render(<PanelSkeleton />);
    expect(container.querySelector(".mm-stale-banner")).toBeNull();
    rerender(<PanelSkeleton staleBanner />);
    const root = container.querySelector(".mm-skeleton")!;
    expect(aboveGrid(root)).toEqual(["mm-stale-banner"]);
    const banner = root.querySelector(":scope > .mm-stale-banner")!;
    expect(banner.tagName).toBe("P");
    expect(banner).toHaveTextContent(UI_COPY.staleBanner);
    expect(banner).toHaveAttribute("aria-hidden", "true");
    expect(banner).not.toHaveAttribute("role");
  });

  // As in T12, the new route tree arrives inside the transition: the page
  // re-renders with the new key while the slot still shows its skeleton,
  // and the panel shows when the navigation settles. A Back or Forward
  // (popstate) is no transition of ours, so the keyed Suspense shows its
  // fallback, SlotSkeleton, while the panel streams.
  test("a switch from a panel with the banner: the pending skeleton holds it above the grid, as the panel the switch lands on does", async () => {
    const nav = pendingNavigation();
    router.push.mockImplementation(() => nav.promise);
    const { container, rerender } = render(
      <SlotPage paramsKey="a" evaluation={okEvaluation(true)} />,
    );
    const okPanel = () =>
      container.querySelector('.mm-result[data-status="ok"]');
    const settledAbove = aboveGrid(okPanel()!);
    expect(settledAbove).toEqual(["mm-stale-banner"]);

    await switchToFoil();
    expect(router.push).toHaveBeenCalledOnce();
    const pending = skeleton()!;
    expect(pending).not.toBeNull();
    expect(okPanel()).toBeNull();
    expect(aboveGrid(pending)).toEqual(settledAbove);
    expect(pending.querySelector(".mm-selector-row")).not.toBeNull();

    rerender(<SlotPage paramsKey="b" evaluation={okEvaluation(true)} />);
    expect(skeleton()).not.toBeNull();
    await nav.settle();
    expect(skeleton()).toBeNull();
    expect(aboveGrid(okPanel()!)).toEqual(settledAbove);
  });

  test("a Back or Forward while the panel streams: the Suspense fallback holds the banner too", () => {
    const { rerender } = render(
      <SlotPage paramsKey="a" evaluation={okEvaluation(true)} />,
    );
    rerender(<SlotPage paramsKey="c" streaming />);
    const fallback = skeleton()!;
    expect(fallback).not.toBeNull();
    expect(aboveGrid(fallback)).toEqual(["mm-stale-banner"]);
  });

  test("a switch from a panel without the banner reserves nothing, and the slot follows the latest panel", async () => {
    const first = pendingNavigation();
    router.push.mockImplementation(() => first.promise);
    const { rerender } = render(
      <SlotPage paramsKey="a" evaluation={okEvaluation(false)} />,
    );
    await switchToFoil();
    expect(aboveGrid(skeleton()!)).toEqual([]);

    // The switch lands on a panel with the banner; the next switch keeps it.
    rerender(<SlotPage paramsKey="b" evaluation={okEvaluation(true)} />);
    await first.settle();
    expect(skeleton()).toBeNull();
    const second = pendingNavigation();
    router.push.mockImplementation(() => second.promise);
    await switchToFoil();
    expect(aboveGrid(skeleton()!)).toEqual(["mm-stale-banner"]);
    rerender(<SlotPage paramsKey="c" evaluation={okEvaluation(false)} />);
    await second.settle();

    // And a fresh panel drops it again, for the pending skeleton and the fallback.
    const third = pendingNavigation();
    router.push.mockImplementation(() => third.promise);
    await switchToFoil();
    expect(aboveGrid(skeleton()!)).toEqual([]);
    await third.settle();
    rerender(<SlotPage paramsKey="d" streaming />);
    expect(aboveGrid(skeleton()!)).toEqual([]);
  });

  test("the first load's fallback has no banner: nothing has reported one yet", () => {
    render(<SlotPage paramsKey="a" streaming />);
    expect(aboveGrid(skeleton()!)).toEqual([]);
  });
});

// S2.5 T14 (AC-13, S2.5d10, S2.5d12): the mobile skeleton reserves the dock
// and the chip line the last settled panel had. The slot reads that panel
// from its own DOM: an ok panel marks the next skeleton data-dock (which
// also keeps the entry form hidden below 768 px); an error or a miss does
// not. Before any panel settles, the fallback assumes an ok panel.
describe("the mobile skeleton's dock and chip line (S2.5 T14)", () => {
  test("PanelSkeleton holds one dock slot and one chip-line slot; data-dock only when asked", () => {
    const { container, rerender } = render(<PanelSkeleton />);
    const root = () => container.querySelector(".mm-skeleton")!;
    expect(root().querySelectorAll('[data-skeleton-part="dock"]')).toHaveLength(
      1,
    );
    expect(
      root().querySelectorAll('[data-skeleton-part="chips"]'),
    ).toHaveLength(1);
    // The chip line sits in the heading, after the set line.
    expect(
      root().querySelector(
        '.mm-card-heading > [data-skeleton-part="set"] + [data-skeleton-part="chips"]',
      ),
    ).not.toBeNull();
    // The dock slot is the skeleton's last child, as the dock is the panel's.
    expect(root().lastElementChild).toHaveAttribute(
      "data-skeleton-part",
      "dock",
    );
    expect(root()).not.toHaveAttribute("data-dock");
    rerender(<PanelSkeleton dock chipRowHeight={0} />);
    expect(root()).toHaveAttribute("data-dock");
    expect(root().querySelector('[data-skeleton-part="chips"]')).toBeNull();
  });

  test("the first load's fallback carries data-dock and one chip line", () => {
    render(<SlotPage paramsKey="a" streaming />);
    const fallback = skeleton()!;
    expect(fallback).toHaveAttribute("data-dock");
    expect(
      fallback.querySelector<HTMLElement>('[data-skeleton-part="chips"]')!.style
        .height,
    ).toBe("28px");
  });

  test("after an ok panel settled, the pending skeleton carries data-dock; with no chips it reserves no chip line", async () => {
    const nav = pendingNavigation();
    router.push.mockImplementation(() => nav.promise);
    render(<SlotPage paramsKey="a" evaluation={okEvaluation(false)} />);
    await switchToFoil();
    const pending = skeleton()!;
    expect(pending).toHaveAttribute("data-dock");
    expect(pending.querySelector('[data-skeleton-part="chips"]')).toBeNull();
    await nav.settle();
  });

  test("after an ok panel with chips settled, the pending skeleton reserves its chip line", async () => {
    const nav = pendingNavigation();
    router.push.mockImplementation(() => nav.promise);
    const e = okEvaluation(false);
    const tiers = withCategory(
      e.tiers,
      classifyFixtureNamed("CL-RESERVED").expected,
    );
    const withChips = {
      ...e,
      tiers,
      recommendation: servedRecommendation(tiers),
    };
    const { container } = render(
      <SlotPage paramsKey="a" evaluation={withChips} />,
    );
    expect(container.querySelector(".mm-category-chips")).not.toBeNull();
    await switchToFoil();
    expect(
      skeleton()!.querySelector<HTMLElement>('[data-skeleton-part="chips"]')!
        .style.height,
    ).toBe("28px");
    await nav.settle();
  });

  test("a resize that rewraps the chip row updates the next skeleton's chip line (PR #29 Codex review)", () => {
    // A rotation rewraps the chips with no DOM change: only a ResizeObserver
    // on the slot sees it.
    const resized: (() => void)[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly callback: () => void) {}
        observe() {
          resized.push(this.callback);
        }
        unobserve() {}
        disconnect() {}
      },
    );
    let chipHeight = 0;
    const rect = vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: Element) {
        const height = this.classList.contains("mm-category-chips")
          ? chipHeight
          : 0;
        return { height } as DOMRect;
      });
    try {
      const e = okEvaluation(false);
      const tiers = withCategory(
        e.tiers,
        classifyFixtureNamed("CL-RESERVED").expected,
      );
      const withChips = {
        ...e,
        tiers,
        recommendation: servedRecommendation(tiers),
      };
      const { rerender } = render(
        <SlotPage paramsKey="a" evaluation={withChips} />,
      );
      expect(resized.length).toBeGreaterThan(0);
      chipHeight = 56;
      act(() => resized.forEach((callback) => callback()));
      rerender(<SlotPage paramsKey="b" streaming />);
      expect(
        skeleton()!.querySelector<HTMLElement>('[data-skeleton-part="chips"]')!
          .style.height,
      ).toBe("56px");
    } finally {
      rect.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  test("after an error panel settled, a retry's pending skeleton has no data-dock", async () => {
    const nav = pendingNavigation();
    router.refresh.mockImplementation(() => nav.promise);
    render(<SlotPage paramsKey="a" evaluation={{ status: "error" }} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    });
    const pending = skeleton()!;
    expect(pending).not.toBeNull();
    expect(pending).not.toHaveAttribute("data-dock");
    await nav.settle();
  });

  test("after a miss settled, a Back's streaming fallback has no data-dock", () => {
    const { rerender } = render(
      <SlotPage paramsKey="a" evaluation={okEvaluation(false)} />,
    );
    rerender(<SlotPage paramsKey="b" evaluation={{ status: "not_found" }} />);
    rerender(<SlotPage paramsKey="c" streaming />);
    expect(skeleton()).not.toHaveAttribute("data-dock");
  });

  test("an ok panel after a miss brings data-dock back for the next fallback", () => {
    const { rerender } = render(
      <SlotPage paramsKey="a" evaluation={{ status: "not_found" }} />,
    );
    rerender(<SlotPage paramsKey="b" evaluation={okEvaluation(false)} />);
    rerender(<SlotPage paramsKey="c" streaming />);
    expect(skeleton()).toHaveAttribute("data-dock");
  });
});

// --- S2.11 T8 (AC-4; S2.11d5): the skeleton remembers the heading ---------
// Rewritten from S2.10's "the skeleton remembers the column" (its T5 and
// T6): the slot now reads the settled heading's height, not the column's.
describe("the skeleton remembers the heading (S2.11)", () => {
  const HEADING_HEIGHT = "--mm-skeleton-heading-height";
  const rootHeight = (root: HTMLElement | null) =>
    root!.style.getPropertyValue(HEADING_HEIGHT);

  /** Stubs every .mm-card-heading's height; returns a setter and a restore. */
  function stubHeadingHeight(initial: number) {
    let height = initial;
    const rect = vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: Element) {
        return {
          height: this.classList.contains("mm-card-heading") ? height : 0,
        } as DOMRect;
      });
    return {
      set: (next: number) => (height = next),
      restore: () => rect.mockRestore(),
    };
  }

  test("PanelSkeleton carries headingHeight as --mm-skeleton-heading-height on its root, and nothing for none or 0", () => {
    const { container, rerender } = render(<PanelSkeleton />);
    const root = () => container.querySelector<HTMLElement>(".mm-skeleton");
    expect(rootHeight(root())).toBe("");
    expect(root()!.getAttribute("style")).toBeNull();
    rerender(<PanelSkeleton headingHeight={125.2} />);
    expect(rootHeight(root())).toBe("125.2px");
    // React empties, rather than removes, a style attribute it set before.
    rerender(<PanelSkeleton headingHeight={0} />);
    expect(rootHeight(root())).toBe("");
  });

  test("after an ok panel settled, the pending skeleton and the Suspense fallback carry its heading height", async () => {
    const stub = stubHeadingHeight(125.2);
    try {
      const nav = pendingNavigation();
      router.push.mockImplementation(() => nav.promise);
      const { rerender } = render(
        <SlotPage paramsKey="a" evaluation={okEvaluation(false)} />,
      );
      await switchToFoil();
      const pending = skeleton()!;
      expect(rootHeight(pending)).toBe("125.2px");
      // The route shell commits with the panel still streaming.
      rerender(<SlotPage paramsKey="b" streaming />);
      await nav.settle();
      const fallback = skeleton()!;
      expect(fallback).not.toBe(pending);
      expect(rootHeight(fallback)).toBe("125.2px");
    } finally {
      stub.restore();
    }
  });

  test("a resize before the switch updates the remembered height", async () => {
    const resized: (() => void)[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly callback: () => void) {}
        observe() {
          resized.push(this.callback);
        }
        unobserve() {}
        disconnect() {}
      },
    );
    const stub = stubHeadingHeight(125.2);
    try {
      const nav = pendingNavigation();
      router.push.mockImplementation(() => nav.promise);
      render(<SlotPage paramsKey="a" evaluation={okEvaluation(false)} />);
      expect(resized.length).toBeGreaterThan(0);
      stub.set(94.4);
      act(() => resized.forEach((callback) => callback()));
      await switchToFoil();
      expect(rootHeight(skeleton())).toBe("94.4px");
      await nav.settle();
    } finally {
      stub.restore();
      vi.unstubAllGlobals();
    }
  });

  test("after an error panel settled, the next skeleton carries no height", async () => {
    const stub = stubHeadingHeight(125.2);
    try {
      const { rerender } = render(
        <SlotPage paramsKey="a" evaluation={okEvaluation(false)} />,
      );
      rerender(<SlotPage paramsKey="b" evaluation={{ status: "error" }} />);
      const nav = pendingNavigation();
      router.refresh.mockImplementation(() => nav.promise);
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Retry" }));
      });
      const pending = skeleton()!;
      expect(rootHeight(pending)).toBe("");
      expect(pending.getAttribute("style")).toBeNull();
      await nav.settle();
      rerender(<SlotPage paramsKey="c" streaming />);
      expect(rootHeight(skeleton())).toBe("");
    } finally {
      stub.restore();
    }
  });

  // Critique S211-LS-1: a message panel has no heading to remember, so the
  // skeleton after it falls back to the first load's guess from 768 px (one
  // chip line), and a Retry that lands on a card with chips keeps the art
  // still. Phones keep S2.5d12's "no chip line after a message panel": the
  // line carries the wide-only modifier MOBILE hides.
  test("after an error panel, a Retry's skeleton reserves the first load's chip line, wide-only (critique S211-LS-1)", async () => {
    const nav = pendingNavigation();
    router.refresh.mockImplementation(() => nav.promise);
    const { rerender } = render(
      <SlotPage paramsKey="a" evaluation={{ status: "error" }} />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    });
    const chips = () =>
      skeleton()!.querySelector<HTMLElement>('[data-skeleton-part="chips"]');
    expect(chips()).not.toBeNull();
    expect(chips()!.style.height).toBe("28px");
    expect(chips()!.className).toBe(
      "mm-skeleton-chips mm-skeleton-chips--wide-only",
    );
    expect(
      skeleton()!.querySelector(
        '.mm-card-heading > [data-skeleton-part="set"] + [data-skeleton-part="chips"]',
      ),
    ).not.toBeNull();
    // The shell commits with the panel still streaming: the fallback too.
    rerender(<SlotPage paramsKey="b" streaming />);
    await nav.settle();
    expect(chips()!.className).toBe(
      "mm-skeleton-chips mm-skeleton-chips--wide-only",
    );
  });

  test("a first load's chip line, and one after an ok panel with chips, show at every width (critique S211-LS-1)", () => {
    const { rerender } = render(<SlotPage paramsKey="a" streaming />);
    const chips = () =>
      skeleton()!.querySelector('[data-skeleton-part="chips"]')!.className;
    expect(chips()).toBe("mm-skeleton-chips");
    const e = okEvaluation(false);
    const tiers = withCategory(
      e.tiers,
      classifyFixtureNamed("CL-RESERVED").expected,
    );
    rerender(
      <SlotPage
        paramsKey="b"
        evaluation={{
          ...e,
          tiers,
          recommendation: servedRecommendation(tiers),
        }}
      />,
    );
    rerender(<SlotPage paramsKey="c" streaming />);
    expect(chips()).toBe("mm-skeleton-chips");
  });

  test("a first load's Suspense fallback carries no height", () => {
    const stub = stubHeadingHeight(125.2);
    try {
      render(<SlotPage paramsKey="a" streaming />);
      const fallback = skeleton()!;
      expect(rootHeight(fallback)).toBe("");
      expect(fallback.getAttribute("style")).toBeNull();
    } finally {
      stub.restore();
    }
  });

  test("no element carries S2.10's --mm-skeleton-main-height", async () => {
    const stub = stubHeadingHeight(125.2);
    try {
      const nav = pendingNavigation();
      router.push.mockImplementation(() => nav.promise);
      const { container } = render(
        <SlotPage paramsKey="a" evaluation={okEvaluation(false)} />,
      );
      await switchToFoil();
      const carriers = [
        ...container.querySelectorAll<HTMLElement>("[style]"),
      ].filter(
        (el) => el.style.getPropertyValue("--mm-skeleton-main-height") !== "",
      );
      expect(carriers).toEqual([]);
      expect(
        skeleton()!.style.getPropertyValue("--mm-skeleton-heading-height"),
      ).toBe("125.2px");
      await nav.settle();
    } finally {
      stub.restore();
    }
  });
});

// S2.8 T10 (AC-8; S2.8d5): the skeleton's graph placeholder, last in its
// column at the graph panel's place, so the page below holds still.
describe("the graph placeholder (S2.8 T10)", () => {
  const expectPlaceholder = (root: HTMLElement) => {
    const parts = root.querySelectorAll('[data-skeleton-part="graph"]');
    expect(parts).toHaveLength(1);
    const graph = parts[0] as HTMLElement;
    const main = root.querySelector(".mm-result-main")!;
    expect(main.lastElementChild).toBe(graph);
    expect(graph.previousElementSibling).toHaveClass("mm-rec-panel");
    expect(graph.className).toBe("mm-price-graph mm-skeleton-block");
    expect(graph.textContent).toBe("");
    expect(graph.children).toHaveLength(0);
    expect(graph.closest('[role="status"]')).toBe(root);
    return graph.outerHTML;
  };

  test("PanelSkeleton carries one placeholder, after the panel, inside the status root", () => {
    render(<PanelSkeleton />);
    expectPlaceholder(skeleton()!);
  });

  test("SlotSkeleton, the Suspense fallback, carries the same", () => {
    render(<SlotPage paramsKey="a" streaming />);
    expectPlaceholder(skeleton()!);
  });

  test("with every option set the placeholder is still there and unchanged", () => {
    const plain = render(<PanelSkeleton />);
    const base = expectPlaceholder(skeleton()!);
    plain.unmount();
    render(
      <PanelSkeleton
        headingHeight={94}
        afterMessage
        chipRowHeight={0}
        staleBanner
        dock
      />,
    );
    expect(expectPlaceholder(skeleton()!)).toBe(base);
  });
});
