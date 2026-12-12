"use client";

// One shared transition for the result page (S2.1d10, AC-8). The entry form,
// the retry button and the selectors (S2.3) navigate inside it, and
// ResultSlot swaps the previous panel for the skeleton while it is pending,
// so a stale result never sits beside a pending compute.
//
// A selector switch remounts the keyed Suspense, so the control just used
// unmounts. The switch records which control changed and the href it pushed
// (S2.3d7, AC-12). The next panel to mount takes the request: the selectors
// focus the control only when they show the selection that href names, and
// the error panel's Retry focuses itself (S2.3 ADV-2), so a switch never
// leaves focus on <body> and a stale request never moves focus on a later
// Back or Forward. Any other navigation or a refresh clears it.
//
// S5.1 (F5 W2, S5.1d10): a switch also parks one log for the page it pushed.
// The selectors' change handler parks it right after navigating; the next
// panel's RecommendationLogger takes it only on that page and then invokes
// the Server Action. The action is never dispatched while the switch's own
// navigation is pending: Next's router holds a navigation's commit behind a
// Server Action queued after it (S5.1 Deviation 9).
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";

/** The control a selector switch returns focus to. */
export type FocusTarget = "printing" | "finish";

/** A selector switch's pending focus request. */
export interface FocusRequest {
  /** The control that changed. */
  readonly target: FocusTarget;
  /** The href the switch pushed: the selectors focus only on that page. */
  readonly href: string;
}

export interface NavigateOptions {
  /** Return focus to this control when the selectors next mount. */
  readonly focus?: FocusTarget;
}

export interface ResultNavigation {
  /** A navigation or refresh started here has not finished. */
  readonly isPending: boolean;
  /**
   * How many selector switches (navigations with a focus target) started
   * here. The entry form resets its unsubmitted edits when it changes, since
   * a switch evaluates the URL's card and price (S2.3 ADV-6).
   */
  readonly switches: number;
  /**
   * router.push(href) inside the transition; records or clears the focus
   * request. With a focus target (a selector switch) the scroll position is
   * kept.
   */
  navigate(href: string, options?: NavigateOptions): void;
  /** router.refresh() inside the transition; clears the focus request. */
  refresh(): void;
  /** The pending focus request, cleared as it is returned; null when none. */
  takeFocus(): FocusRequest | null;
  /**
   * Parks one recommendation log for the page `href` names (pathname plus
   * search), replacing any parked one (S5.1d10).
   */
  logSwitch(href: string): void;
  /**
   * True once when a log is parked for `href`, which it then clears; false
   * otherwise, leaving a log parked for another page in place.
   */
  takeSwitchLog(href: string): boolean;
}

const ResultNavigationContext = createContext<ResultNavigation | null>(null);

function useOwnNavigation(): ResultNavigation {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [switches, setSwitches] = useState(0);
  const focusRequest = useRef<FocusRequest | null>(null);
  const parkedLog = useRef<string | null>(null);
  const takeFocus = useCallback(() => {
    const request = focusRequest.current;
    focusRequest.current = null;
    return request;
  }, []);
  const logSwitch = useCallback((href: string) => {
    parkedLog.current = href;
  }, []);
  const takeSwitchLog = useCallback((href: string) => {
    if (parkedLog.current !== href) return false;
    parkedLog.current = null;
    return true;
  }, []);
  return useMemo(
    () => ({
      isPending,
      switches,
      // The router's promise (when it returns one) keeps the transition
      // pending until the navigation settles.
      navigate: (href: string, options?: NavigateOptions) => {
        focusRequest.current =
          options?.focus === undefined ? null : { target: options.focus, href };
        if (options?.focus !== undefined) setSwitches((n) => n + 1);
        // A navigation that is not a switch (a form submit) drops a parked
        // switch log: that submit's own marker logs its page.
        else parkedLog.current = null;
        // A selector switch re-evaluates the card in place, so it keeps the
        // scroll position instead of jumping to the top (S2.3 Deviation 3).
        startTransition(() =>
          options?.focus === undefined
            ? router.push(href)
            : router.push(href, { scroll: false }),
        );
      },
      refresh: () => {
        focusRequest.current = null;
        startTransition(() => router.refresh());
      },
      takeFocus,
      logSwitch,
      takeSwitchLog,
    }),
    [isPending, switches, router, takeFocus, logSwitch, takeSwitchLog],
  );
}

/** Shares one transition between the form, the retry button, the selectors and ResultSlot. */
export function ResultNavigationProvider({
  children,
}: {
  children: ReactNode;
}) {
  const navigation = useOwnNavigation();
  return (
    <ResultNavigationContext.Provider value={navigation}>
      {children}
    </ResultNavigationContext.Provider>
  );
}

/** The shared transition inside a provider; outside one (on /evaluate), a transition of the caller's own. */
export function useResultNavigation(): ResultNavigation {
  const shared = useContext(ResultNavigationContext);
  const own = useOwnNavigation();
  return shared ?? own;
}
