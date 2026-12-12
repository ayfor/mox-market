// S5.1 T12 (AC-10; S5.1d9) and T13 (AC-5's client half; S5.1d12):
// RecommendationLogger sends the panel's LogRequest exactly once, and only
// after a submit (its one-shot marker, removed first) or a switch (a log
// parked for this page). A reload, Back or Forward, a shared link or a
// direct GET sends nothing. useLogRowId() is the row id or null, and the
// panel renders the same whatever the action does.
import { consumerMarkerKey, submitMarkerKey } from "@/lib/entry-submit";
import type { LogRequest, LogResult } from "@/lib/recommendation-log/types";
import { act, render, screen } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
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
