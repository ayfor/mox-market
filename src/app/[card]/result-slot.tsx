"use client";

// Where the result renders (AC-8; S2.1d10). While a navigation or retry from
// the shared transition is pending, the slot shows the skeleton instead of its
// children, so the previous panel unmounts the moment the user submits.
//
// The stale banner (S2.1, C1.31) reports global sync freshness, so the panel
// a switch lands on shows it whenever the panel before did. The slot sits
// outside the keyed Suspense and remembers whether the last settled panel
// showed it; both skeletons (this slot's pending one and the Suspense
// fallback, SlotSkeleton) reserve it, so the selector row and the result
// grid do not move when the panel lands (S2.3 ADV-1, AC-12).
//
// S2.5 (AC-13, S2.5d10, S2.5d12): the slot also remembers what the last
// settled panel looked like on a phone: whether it was an ok panel (so the
// skeleton reserves the price dock and keeps the entry form hidden) and how
// tall its category chip row was. It reads both from its own DOM whenever its
// content changes or it resizes, so the panels need no report of their own. Before any
// panel has settled it assumes an ok panel with one chip line, since a
// result link usually lands ok.
//
// S2.7 (critique S27-RACE-1): on a switch the pending skeleton hands over to
// SlotSkeleton when the route shell commits, while the panel still streams.
// The slot records when the pending wait began, until a panel settles, and
// SlotSkeleton's selector-slot indicators resume from it instead of
// restarting their 300 ms reveal. A first load or a Back has no such wait.
//
// S2.11 (AC-4, S2.11d5): the slot also reads the settled ok panel's heading
// height, and both skeletons carry it, so from 768 px the art under the
// heading does not move on a switch, for a two-line name or a chipless card
// too. A non-ok panel, or no panel yet, gives 0 and the skeleton's heading
// takes its own bars and chip line. After a non-ok panel that chip line is
// wide-only: the first load's guess from 768 px, none on phones (critique
// S211-LS-1).
import { useResultNavigation } from "@/components/result-navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { DEFAULT_CHIP_ROW_HEIGHT, PanelSkeleton } from "./panel-skeleton";

/** What the last settled panel looked like, for the next skeleton. */
interface SettledShape {
  /** It was an ok panel (insufficient_data included), so it had the dock. */
  readonly ok: boolean;
  /** Its chip row's height in px, 0 with no chips. */
  readonly chipRowHeight: number;
  /** Its .mm-card-heading height in px, 0 for a non-ok panel or none (S2.11d5). */
  readonly headingHeight: number;
}

const FIRST_LOAD: SettledShape = {
  ok: true,
  chipRowHeight: DEFAULT_CHIP_ROW_HEIGHT,
  headingHeight: 0,
};

interface SlotBanner {
  /** The last settled panel showed the stale banner. */
  readonly shown: boolean;
  readonly report: (shown: boolean) => void;
  /** The last settled panel's shape (S2.5d12). */
  readonly settled: SettledShape;
  /** performance.now() when the pending wait the slot showed began; null when none is unsettled. */
  readonly pendingSince: () => number | null;
}

const SlotBannerContext = createContext<SlotBanner>({
  shown: false,
  report: () => {},
  settled: FIRST_LOAD,
  pendingSince: () => null,
});

/** The settled panel inside `slot`, or null while only a skeleton (or nothing) shows. */
function settledShape(slot: HTMLElement): SettledShape | null {
  const panel = slot.querySelector<HTMLElement>(".mm-result:not(.mm-skeleton)");
  if (panel === null) return null;
  if (panel.dataset.status !== "ok") {
    return { ok: false, chipRowHeight: 0, headingHeight: 0 };
  }
  const chips = panel.querySelector(".mm-category-chips");
  const height = chips?.getBoundingClientRect().height ?? 0;
  const heading = panel.querySelector(".mm-card-heading");
  // jsdom lays nothing out: a chip row there counts as one line.
  return {
    ok: true,
    chipRowHeight:
      chips === null ? 0 : height > 0 ? height : DEFAULT_CHIP_ROW_HEIGHT,
    headingHeight: heading?.getBoundingClientRect().height ?? 0,
  };
}

export function ResultSlot({ children }: { children: ReactNode }) {
  const { isPending } = useResultNavigation();
  const [bannerShown, setBannerShown] = useState(false);
  const [settled, setSettled] = useState<SettledShape>(FIRST_LOAD);
  const waitStart = useRef<number | null>(null);
  const slot = useRef<HTMLDivElement>(null);
  const pendingSince = useCallback(() => waitStart.current, []);
  const banner = useMemo<SlotBanner>(
    () => ({
      shown: bannerShown,
      report: setBannerShown,
      settled,
      pendingSince,
    }),
    [bannerShown, settled, pendingSince],
  );

  // Before paint, in the commit that mounts the pending skeleton, so the
  // time matches its indicators' animation start.
  useLayoutEffect(() => {
    if (isPending) waitStart.current = performance.now();
  }, [isPending]);

  const read = useCallback(() => {
    if (slot.current === null) return;
    const shape = settledShape(slot.current);
    if (shape === null) return;
    waitStart.current = null;
    setSettled((last) =>
      last.ok === shape.ok &&
      last.chipRowHeight === shape.chipRowHeight &&
      last.headingHeight === shape.headingHeight
        ? last
        : shape,
    );
  }, []);

  // Every render, every change streamed into the Suspense below it, and
  // every resize of the slot: a rotation or a resized window can rewrap the
  // chip row with no DOM change (PR #29 Codex review).
  useLayoutEffect(() => {
    if (!isPending) read();
  });
  useEffect(() => {
    const node = slot.current;
    if (node === null) return;
    const observers: { disconnect: () => void }[] = [];
    if (typeof MutationObserver !== "undefined") {
      const mutations = new MutationObserver(() => read());
      mutations.observe(node, { childList: true, subtree: true });
      observers.push(mutations);
    }
    if (typeof ResizeObserver !== "undefined") {
      const resizes = new ResizeObserver(() => read());
      resizes.observe(node);
      observers.push(resizes);
    }
    return () => observers.forEach((o) => o.disconnect());
  }, [read]);

  return (
    <SlotBannerContext.Provider value={banner}>
      <div className="mm-result-slot" ref={slot}>
        {isPending ? (
          <PanelSkeleton
            staleBanner={bannerShown}
            dock={settled.ok}
            chipRowHeight={settled.chipRowHeight}
            headingHeight={settled.headingHeight}
            afterMessage={!settled.ok}
          />
        ) : (
          children
        )}
      </div>
    </SlotBannerContext.Provider>
  );
}

/** The keyed Suspense's fallback: the skeleton, with the banner, dock, chip line and heading height the last panel showed. */
export function SlotSkeleton() {
  const { shown, settled, pendingSince } = useContext(SlotBannerContext);
  // Fixed at mount, when its indicators' animations start (S27-RACE-1).
  const [elapsedMs] = useState(() => {
    const since = pendingSince();
    return since === null ? 0 : Math.max(0, performance.now() - since);
  });
  return (
    <PanelSkeleton
      staleBanner={shown}
      dock={settled.ok}
      chipRowHeight={settled.chipRowHeight}
      headingHeight={settled.headingHeight}
      afterMessage={!settled.ok}
      indicatorElapsedMs={elapsedMs}
    />
  );
}

/** Rendered by every ok panel: tells the slot whether it shows the stale banner. Renders nothing. */
export function StaleBannerReport({ shown }: { shown: boolean }) {
  const { report } = useContext(SlotBannerContext);
  useEffect(() => {
    report(shown);
  }, [report, shown]);
  return null;
}
