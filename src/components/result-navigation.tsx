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
//
// A parked log never outlives the navigation it was parked for (PR #28
// review, S51-UNHAPPY-1; AC-10): the next panel to mount takes it whatever
// page it shows, so a panel for another page (Back to the previous query)
// drops it, and a Back or Forward (popstate) drops it before any panel
// mounts. A popstate also removes the marker of the last submit, so a submit
// abandoned with Back or Forward never logs a later visit. That record lives
// in module scope, not in a hook: a submit from / or /evaluate unmounts the
// submitting page's hook when the result route commits, and a Back while the
// result is still suspended must still find it (PR #28 Codex review). A
// panel that cannot log (the error panel, a lookup miss) consumes the page's
// triggers too; the error panel re-parks them in memory for its Retry, so a
// reload drops them (LogTriggerHandoff).
import { clearSubmitMarker } from "@/lib/submit-marker";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";

/**
 * The control a switch returns focus to: a selector, or the mobile price
 * dock's Evaluate button after a dock submit (S2.5d9).
 */
export type FocusTarget = "printing" | "finish" | "dock";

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
  /**
   * A currency switch (S2.9d11): keeps the scroll position and resets the
   * entry form's unsubmitted edits like a selector switch (critique
   * S29-SPEC-1), but is not a submit (no marker is tracked) and logs nothing.
   */
  readonly keepScroll?: boolean;
}

export interface ResultNavigation {
  /** A navigation or refresh started here has not finished. */
  readonly isPending: boolean;
  /**
   * How many selector switches (navigations with a focus target) and
   * currency switches (keepScroll) started here. The entry form resets its
   * unsubmitted edits when it changes, since a switch evaluates the URL's
   * card and price (S2.3 ADV-6, critique S29-SPEC-1).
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
  /**
   * The pending focus request, cleared as it is returned; null when none.
   * With `targets`, only a request for one of them is returned and cleared;
   * any other stays for the control it names (S2.5d9: the selectors leave a
   * dock request for the dock, which mounts after them).
   */
  takeFocus(targets?: readonly FocusTarget[]): FocusRequest | null;
  /**
   * Parks one recommendation log for the page `href` names (pathname plus
   * search), replacing any parked one (S5.1d10).
   */
  logSwitch(href: string): void;
  /**
   * True once when a log is parked for `href`; false otherwise. Either way
   * the parked log is cleared: a panel mounting for another page means the
   * parked navigation was abandoned (S51-UNHAPPY-1).
   */
  takeSwitchLog(href: string): boolean;
}

const ResultNavigationContext = createContext<ResultNavigation | null>(null);

// The href of the last submit (a navigation without a focus target), whose
// marker a Back or Forward removes. Module scope, so it survives the route
// transition that unmounts the hook that submitted (PR #28 Codex review).
let lastSubmit: string | null = null;
let listeningForPopState = false;

function dropLastSubmit() {
  if (lastSubmit !== null) clearSubmitMarker(lastSubmit);
  lastSubmit = null;
}

/** Records a submit's href; the first call starts the one popstate listener. */
function trackSubmit(href: string) {
  lastSubmit = href;
  if (listeningForPopState || typeof window === "undefined") return;
  window.addEventListener("popstate", dropLastSubmit);
  listeningForPopState = true;
}

function useOwnNavigation(): ResultNavigation {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [switches, setSwitches] = useState(0);
  const focusRequest = useRef<FocusRequest | null>(null);
  const parkedLog = useRef<string | null>(null);
  useEffect(() => {
    const onPopState = () => {
      parkedLog.current = null;
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  const takeFocus = useCallback((targets?: readonly FocusTarget[]) => {
    const request = focusRequest.current;
    if (request === null) return null;
    if (targets !== undefined && !targets.includes(request.target)) {
      return null;
    }
    focusRequest.current = null;
    return request;
  }, []);
  const logSwitch = useCallback((href: string) => {
    parkedLog.current = href;
  }, []);
  const takeSwitchLog = useCallback((href: string) => {
    const parked = parkedLog.current === href;
    parkedLog.current = null;
    return parked;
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
        // A currency switch counts too (critique S29-SPEC-1): it evaluates
        // the URL's card and its converted price, so an unsubmitted edit is
        // dropped rather than read in the new currency.
        if (options?.focus !== undefined || options?.keepScroll === true) {
          setSwitches((n) => n + 1);
        }
        // A submit (an entry form's navigation, or the price dock's, which
        // writes a marker but returns focus like a switch, S2.5d9) drops a
        // parked switch log, since its own marker logs its page, and is
        // tracked so a Back or Forward removes its marker. The dock pushes
        // a query-only href; its marker key carries the current pathname.
        if (options?.keepScroll === true && options.focus === undefined) {
          // A currency switch logs nothing: no marker, no parked log.
          parkedLog.current = null;
        } else if (options?.focus === undefined || options.focus === "dock") {
          parkedLog.current = null;
          trackSubmit(
            href.startsWith("?") ? window.location.pathname + href : href,
          );
        }
        // A selector or currency switch re-evaluates the card in place, so
        // it keeps the scroll position instead of jumping to the top (S2.3
        // Deviation 3).
        const keep = options?.focus !== undefined || options?.keepScroll;
        startTransition(() =>
          keep ? router.push(href, { scroll: false }) : router.push(href),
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
