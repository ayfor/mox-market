// S5.1 T12 (AC-10; S5.1d9) and T13 (AC-5's client half; S5.1d12):
// RecommendationLogger sends the panel's LogRequest exactly once, and only
// after a submit (its one-shot marker, removed first) or a switch (a log
// parked for this page). A reload, Back or Forward, a shared link or a
// direct GET sends nothing. useLogRowId() is the row id or null, and the
// panel renders the same whatever the action does.
import { ResultSlot } from "@/app/[card]/result-slot";
import { MH2_12_ID } from "@/lib/__fixtures__/esper-sentinel-prints";
import { FORM_LABELS } from "@/lib/copy/result-labels";
import { consumerMarkerKey, submitMarkerKey } from "@/lib/entry-submit";
import type { LogRequest, LogResult } from "@/lib/recommendation-log/types";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode, useEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CurrencyProvider } from "./currency-provider";
import { CurrencyToggles } from "./currency-select";
import { PriceDock } from "./price-dock";
import {
  LogTriggerHandoff,
  RecommendationLogger,
  useLogRowId,
  type LogAction,
} from "./recommendation-logger";
import {
  ResultNavigationProvider,
  useResultNavigation,
} from "./result-navigation";

const router = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const HREF = "/Esper%20Sentinel?price=74.99";
const REQUEST: LogRequest = {
  card: "Esper Sentinel",
  askingPriceCents: 7499,
  finish: "normal",
  finishFromUrl: false,
  printing: null,
};

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "", HREF);
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Shows the row id the logger provides. */
function RowId() {
  const rowId = useLogRowId();
  return <output aria-label="row id">{rowId ?? "none"}</output>;
}

/** The panel content a logger wraps. */
const PANEL = (
  <section aria-label="panel">
    <p>Fair</p>
    <RowId />
  </section>
);

function Logged({
  action,
  children = PANEL,
}: {
  action: LogAction;
  children?: ReactNode;
}) {
  return (
    <ResultNavigationProvider>
      <RecommendationLogger request={REQUEST} action={action}>
        {children}
      </RecommendationLogger>
    </ResultNavigationProvider>
  );
}

const rowId = () => screen.getByRole("status", { name: "row id" });
const settle = () => act(async () => {});

describe("the one-shot submit marker (T12, AC-10)", () => {
  test("(a) a marker at consumerMarkerKey(location) is removed before the one call", async () => {
    window.sessionStorage.setItem(submitMarkerKey(HREF), "uuid");
    let markerAtCall: string | null = "unset";
    const action = vi.fn(async () => {
      markerAtCall = window.sessionStorage.getItem(
        consumerMarkerKey(window.location),
      );
      return { rowId: null };
    });
    render(<Logged action={action} />);
    await settle();
    expect(action).toHaveBeenCalledExactlyOnceWith(REQUEST);
    expect(markerAtCall).toBeNull();
    expect(window.sessionStorage.length).toBe(0);
  });

  test("(b) under StrictMode (mount, unmount, mount) the action is still called once", async () => {
    window.sessionStorage.setItem(submitMarkerKey(HREF), "uuid");
    const action = vi.fn(async () => ({ rowId: null }));
    render(
      <StrictMode>
        <Logged action={action} />
      </StrictMode>,
    );
    await settle();
    expect(action).toHaveBeenCalledOnce();
  });

  test("(c) no marker (reload, Back or Forward, shared link, direct GET): zero calls", async () => {
    const action = vi.fn(async () => ({ rowId: null }));
    render(<Logged action={action} />);
    await settle();
    expect(action).not.toHaveBeenCalled();
  });

  test("(d) a marker for another URL: zero calls, and that marker stays", async () => {
    const other = submitMarkerKey("/Esper%20Sentinel?price=80");
    window.sessionStorage.setItem(other, "uuid");
    const action = vi.fn(async () => ({ rowId: null }));
    render(<Logged action={action} />);
    await settle();
    expect(action).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(other)).toBe("uuid");
  });

  test("(e) a log parked by a switch for this page: one call with the panel's request, no marker needed", async () => {
    const action = vi.fn(async () => ({ rowId: "s".repeat(24) }));
    /** Parks a switch log for HREF, as commitSelection does, then shows the logger. */
    function Switched({ show }: { show: boolean }) {
      const { logSwitch } = useResultNavigation();
      if (!show) logSwitch(HREF);
      return show ? (
        <RecommendationLogger request={REQUEST} action={action}>
          {PANEL}
        </RecommendationLogger>
      ) : null;
    }
    const { rerender } = render(
      <ResultNavigationProvider>
        <Switched show={false} />
      </ResultNavigationProvider>,
    );
    rerender(
      <ResultNavigationProvider>
        <Switched show />
      </ResultNavigationProvider>,
    );
    await settle();
    expect(action).toHaveBeenCalledExactlyOnceWith(REQUEST);
    expect(rowId()).toHaveTextContent("s".repeat(24));
  });

  test.each(["getItem", "removeItem"] as const)(
    "(f) sessionStorage whose %s throws: zero calls, no throw",
    async (method) => {
      window.sessionStorage.setItem(submitMarkerKey(HREF), "uuid");
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new DOMException("blocked", "SecurityError");
      });
      const action = vi.fn(async () => ({ rowId: null }));
      expect(() => render(<Logged action={action} />)).not.toThrow();
      await settle();
      expect(action).not.toHaveBeenCalled();
    },
  );
});

describe("the row id (T13, AC-5)", () => {
  function markedRender(action: LogAction) {
    window.sessionStorage.setItem(submitMarkerKey(HREF), "uuid");
    return render(<Logged action={action} />);
  }

  test('{ rowId: "x" } makes useLogRowId() return "x"', async () => {
    markedRender(async () => ({ rowId: "x" }));
    await settle();
    expect(rowId()).toHaveTextContent("x");
  });

  test.each<[string, LogAction]>([
    ["{ rowId: null }", async () => ({ rowId: null })],
    ["a rejected action", () => Promise.reject(new Error("network"))],
    ["a never-settling action", () => new Promise<LogResult>(() => {})],
  ])("%s leaves it null and the panel identical", async (_, action) => {
    const reference = render(
      <ResultNavigationProvider>{PANEL}</ResultNavigationProvider>,
    );
    const expected = reference.container.innerHTML;
    reference.unmount();
    const { container } = markedRender(action);
    await settle();
    expect(rowId()).toHaveTextContent("none");
    expect(container.innerHTML).toBe(expected);
  });

  test("the logger adds no markup of its own, and no Disagree control renders (S5.2's)", async () => {
    const { container } = markedRender(async () => ({ rowId: "x" }));
    await settle();
    expect(container.firstElementChild?.getAttribute("aria-label")).toBe(
      "panel",
    );
    expect(screen.queryByRole("button", { name: /disagree/i })).toBeNull();
    expect(screen.queryByText(/disagree/i)).toBeNull();
  });

  test("outside a logger, useLogRowId() is null", () => {
    render(<RowId />);
    expect(rowId()).toHaveTextContent("none");
  });
});

// PR #28 review S51-UNHAPPY-1 (AC-10): a switch or submit the user abandoned,
// or one that landed on a panel that cannot log, never logs a later Back,
// Forward or reload. S51-SPEC-1: a resubmit of the same query logs once more.
describe("stale triggers (S51-UNHAPPY-1, S51-SPEC-1)", () => {
  const B = "/Esper%20Sentinel?price=74.99&finish=foil";

  /** Exposes the provider's navigation to the test. */
  const grabbed: { nav?: ReturnType<typeof useResultNavigation> } = {};
  function Grab() {
    const navigation = useResultNavigation();
    useEffect(() => {
      grabbed.nav = navigation;
    });
    return null;
  }
  const nav = () => grabbed.nav!;

  function Page({
    show,
    action,
    error = false,
    miss = false,
  }: {
    show: "none" | "logger" | "handoff";
    action: LogAction;
    error?: boolean;
    miss?: boolean;
  }) {
    return (
      <ResultNavigationProvider>
        <Grab />
        {show === "logger" && (
          <RecommendationLogger request={REQUEST} action={action}>
            {PANEL}
          </RecommendationLogger>
        )}
        {show === "handoff" && <LogTriggerHandoff retryable={error && !miss} />}
      </ResultNavigationProvider>
    );
  }

  test("a switch parked for B, then A's panel mounts (Back): B's later mount sends nothing", async () => {
    const action = vi.fn(async () => ({ rowId: null }));
    const { rerender } = render(<Page show="none" action={action} />);
    act(() => nav().logSwitch(B));
    // A's panel comes back (HREF is the current location).
    rerender(<Page show="logger" action={action} />);
    await settle();
    rerender(<Page show="none" action={action} />);
    // Forward to B.
    window.history.replaceState(null, "", B);
    rerender(<Page show="logger" action={action} />);
    await settle();
    expect(action).not.toHaveBeenCalled();
  });

  test("a switch parked for B, then a popstate before any panel mounts: B's mount sends nothing", async () => {
    const action = vi.fn(async () => ({ rowId: null }));
    const { rerender } = render(<Page show="none" action={action} />);
    act(() => nav().logSwitch(B));
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    window.history.replaceState(null, "", B);
    rerender(<Page show="logger" action={action} />);
    await settle();
    expect(action).not.toHaveBeenCalled();
  });

  test("a submit to B abandoned with Back: its marker goes, and a later visit to B sends nothing", async () => {
    const action = vi.fn(async () => ({ rowId: null }));
    const { rerender } = render(<Page show="none" action={action} />);
    window.sessionStorage.setItem(submitMarkerKey(B), "uuid");
    act(() => nav().navigate(B));
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(window.sessionStorage.getItem(submitMarkerKey(B))).toBeNull();
    window.history.replaceState(null, "", B);
    rerender(<Page show="logger" action={action} />);
    await settle();
    expect(action).not.toHaveBeenCalled();
  });

  test("a submit from / abandoned with Back while the result is suspended: its marker goes (Codex P2)", async () => {
    const action = vi.fn(async () => ({ rowId: null }));
    // The landing form's own navigation (no provider on /).
    const landing = render(<Grab />);
    window.sessionStorage.setItem(submitMarkerKey(B), "uuid");
    act(() => nav().navigate(B));
    // The result route commits: / unmounts, B's provider mounts, its panel
    // still suspended.
    landing.unmount();
    window.history.replaceState(null, "", B);
    const result = render(<Page show="none" action={action} />);
    // Back to /.
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(window.sessionStorage.getItem(submitMarkerKey(B))).toBeNull();
    result.unmount();
    // Forward to B: a fresh result page finds no marker.
    render(<Page show="logger" action={action} />);
    await settle();
    expect(action).not.toHaveBeenCalled();
  });

  test("a parked switch and a marker for the same page: one call, and both are consumed", async () => {
    const action = vi.fn(async () => ({ rowId: null }));
    const { rerender, unmount } = render(<Page show="none" action={action} />);
    window.sessionStorage.setItem(submitMarkerKey(HREF), "uuid");
    act(() => nav().logSwitch(HREF));
    rerender(<Page show="logger" action={action} />);
    await settle();
    expect(action).toHaveBeenCalledOnce();
    expect(window.sessionStorage.length).toBe(0);
    unmount();
    // A reload: a fresh provider, a fresh logger.
    render(<Page show="logger" action={action} />);
    await settle();
    expect(action).toHaveBeenCalledOnce();
  });

  test("a submit that lands on the error panel: a reload sends nothing, but Retry's ok panel logs once", async () => {
    const action = vi.fn(async () => ({ rowId: null }));
    window.sessionStorage.setItem(submitMarkerKey(HREF), "uuid");
    const first = render(<Page show="handoff" error action={action} />);
    await settle();
    expect(window.sessionStorage.length).toBe(0);
    // Retry: the same provider, the ok panel mounts.
    first.rerender(<Page show="logger" error action={action} />);
    await settle();
    expect(action).toHaveBeenCalledOnce();
    first.unmount();

    window.sessionStorage.setItem(submitMarkerKey(HREF), "uuid");
    const second = render(<Page show="handoff" error action={action} />);
    await settle();
    second.unmount();
    // Reload: a fresh provider.
    render(<Page show="logger" action={action} />);
    await settle();
    expect(action).toHaveBeenCalledOnce();
  });

  test("a submit that lands on a lookup miss: its marker goes and nothing is parked", async () => {
    const action = vi.fn(async () => ({ rowId: null }));
    window.sessionStorage.setItem(submitMarkerKey(HREF), "uuid");
    const { rerender } = render(
      <Page show="handoff" error miss action={action} />,
    );
    await settle();
    expect(window.sessionStorage.length).toBe(0);
    rerender(<Page show="logger" action={action} />);
    await settle();
    expect(action).not.toHaveBeenCalled();
  });

  test("a resubmit of the same query inside ResultSlot logs once more and leaves no marker", async () => {
    const action = vi.fn(async () => ({ rowId: null }));
    window.sessionStorage.setItem(submitMarkerKey(HREF), "uuid");
    render(
      <ResultNavigationProvider>
        <Grab />
        <ResultSlot>
          <RecommendationLogger request={{ ...REQUEST }} action={action}>
            {PANEL}
          </RecommendationLogger>
        </ResultSlot>
      </ResultNavigationProvider>,
    );
    await settle();
    expect(action).toHaveBeenCalledOnce();
    // The entry form's submit path, with nothing pending: marker, then push.
    window.sessionStorage.setItem(submitMarkerKey(HREF), "uuid-2");
    await act(async () => nav().navigate(HREF));
    await settle();
    expect(action).toHaveBeenCalledTimes(2);
    expect(window.sessionStorage.length).toBe(0);
  });
});

// S2.5's price dock (S2.5d9) is a submit: it writes the marker for the page
// it pushes, then navigates query-only with a "dock" focus target. The
// landing page's logger consumes that marker once and only once, and the
// navigation is tracked like an entry form's submit (merge of #29 into
// PR #28), so a parked switch is dropped and a Back or Forward removes the
// marker (the Codex P2 rule).
describe("the price dock's submit (S2.5d9 with S5.1d9)", () => {
  const DOCKED = `/Esper%20Sentinel?price=80&finish=normal&printing=${MH2_12_ID}`;

  const grabbed: { nav?: ReturnType<typeof useResultNavigation> } = {};
  function Grab() {
    const navigation = useResultNavigation();
    useEffect(() => {
      grabbed.nav = navigation;
    });
    return null;
  }

  function Docked({
    show,
    action,
  }: {
    show: "dock" | "logger" | "none";
    action: LogAction;
  }) {
    return (
      <ResultNavigationProvider>
        <Grab />
        {show === "dock" && <PriceDock printing={MH2_12_ID} finish="normal" />}
        {show === "logger" && (
          <RecommendationLogger request={REQUEST} action={action}>
            {PANEL}
          </RecommendationLogger>
        )}
      </ResultNavigationProvider>
    );
  }

  async function dockSubmit(price: string) {
    fireEvent.change(screen.getByLabelText(FORM_LABELS.price), {
      target: { value: price },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: FORM_LABELS.submit }));
    });
  }

  test("a dock submit logs once on the page it lands on; a reload or remount sends nothing more", async () => {
    router.push.mockClear();
    const action = vi.fn(async () => ({ rowId: null }));
    const { rerender, unmount } = render(
      <Docked show="dock" action={action} />,
    );
    await dockSubmit("80");
    expect(router.push).toHaveBeenCalledOnce();
    expect(
      window.sessionStorage.getItem(submitMarkerKey(DOCKED)),
    ).not.toBeNull();
    // The new panel lands.
    window.history.replaceState(null, "", DOCKED);
    rerender(<Docked show="logger" action={action} />);
    await settle();
    expect(action).toHaveBeenCalledExactlyOnceWith(REQUEST);
    expect(window.sessionStorage.length).toBe(0);
    // The keyed panel remounts (a later render of the same query).
    rerender(<Docked show="none" action={action} />);
    rerender(<Docked show="logger" action={action} />);
    await settle();
    unmount();
    // A reload: a fresh provider and logger.
    render(<Docked show="logger" action={action} />);
    await settle();
    expect(action).toHaveBeenCalledOnce();
  });

  test("a dock submit abandoned with Back: its marker goes, and a later Forward sends nothing", async () => {
    const action = vi.fn(async () => ({ rowId: null }));
    const { rerender } = render(<Docked show="dock" action={action} />);
    await dockSubmit("80");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(window.sessionStorage.getItem(submitMarkerKey(DOCKED))).toBeNull();
    window.history.replaceState(null, "", DOCKED);
    rerender(<Docked show="logger" action={action} />);
    await settle();
    expect(action).not.toHaveBeenCalled();
  });

  test("a dock submit drops a switch parked earlier: only the dock's page logs, once", async () => {
    const action = vi.fn(async () => ({ rowId: null }));
    const B = "/Esper%20Sentinel?price=74.99&finish=foil";
    const { rerender } = render(<Docked show="dock" action={action} />);
    act(() => grabbed.nav!.logSwitch(B));
    await dockSubmit("80");
    window.history.replaceState(null, "", B);
    rerender(<Docked show="logger" action={action} />);
    await settle();
    expect(action).not.toHaveBeenCalled();
    rerender(<Docked show="none" action={action} />);
    window.history.replaceState(null, "", DOCKED);
    rerender(<Docked show="logger" action={action} />);
    await settle();
    expect(action).toHaveBeenCalledOnce();
  });
});

// --- S2.9 T19 (S2.9d12): a currency switch logs nothing ---------------------
describe("a currency switch (S2.9 T19)", () => {
  const RATE = { rateE4: 14371, date: "2026-12-11" };
  const CAD_HREF = "/Esper%20Sentinel?price=107.77&cur=cad";
  const markers = () =>
    Array.from({ length: window.sessionStorage.length }, (_, i) =>
      window.sessionStorage.key(i),
    ).filter((k) => k?.startsWith("mm:submit:"));

  function SwitchPage({ action, show }: { action: LogAction; show: boolean }) {
    return (
      <CurrencyProvider currency="usd" rate={RATE} resultSwitch>
        <ResultNavigationProvider>
          <CurrencyToggles />
          {show && (
            <RecommendationLogger request={REQUEST} action={action}>
              {PANEL}
            </RecommendationLogger>
          )}
        </ResultNavigationProvider>
      </CurrencyProvider>
    );
  }

  test("writes no submit or switch marker and posts no log, on this page or the one it lands on", async () => {
    const action = vi.fn(async () => ({ rowId: null }));
    const { rerender } = render(<SwitchPage action={action} show />);
    await settle();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "CAD" }));
    });
    expect(router.push).toHaveBeenCalledWith("?price=107.77&cur=cad", {
      scroll: false,
    });
    expect(markers()).toEqual([]);
    // The browser lands on the converted URL and the new panel mounts.
    rerender(<SwitchPage action={action} show={false} />);
    window.history.replaceState(null, "", CAD_HREF);
    rerender(<SwitchPage action={action} show />);
    await settle();
    expect(action).not.toHaveBeenCalled();
    expect(markers()).toEqual([]);
  });
});
