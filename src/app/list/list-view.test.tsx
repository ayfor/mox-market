// S6.1 /list rows (T15, AC-3, AC-7), staleness and markers (T16, AC-8),
// remove, Undo and focus (T17, AC-9), banners and dropped entries (T18,
// AC-6), display currency (T19, AC-10) and hydration (T12, AC-2).
import { CurrencyProvider } from "@/components/currency-provider";
import {
  BUY_EVALUATION,
  BUY_EVALUATION_328,
  CAD_EVALUATION,
  entryFixture,
  INSUFFICIENT_EVALUATION,
  listEvaluation,
  storedList,
} from "@/lib/__fixtures__/list-entries";
import { LIST_COPY } from "@/lib/copy/list";
import { CONFIDENCE_LABELS, KIND_LABELS } from "@/lib/copy/result-labels";
import { LIST_HEADING_ID, LIST_STORAGE_KEY } from "@/lib/list/consts";
import { listEntryOf } from "@/lib/list/entry";
import { createListStore, listStore } from "@/lib/list/store";
import type { ListEntry } from "@/lib/list/types";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ListView } from "./list-view";

const BUY_12 = listEntryOf(BUY_EVALUATION, "Esper Sentinel");
const BUY_328 = listEntryOf(BUY_EVALUATION_328);
const FAIR = listEntryOf(
  listEvaluation({
    askingPriceCents: 3900,
    recommendation: { kind: "fair", confidence: "medium" },
    signals: { deltaBp: -250, marketPriceCents: 4000 },
  }),
);
const INSUFFICIENT = listEntryOf(INSUFFICIENT_EVALUATION);
const RATE = { rateE4: 13700, date: "2026-12-12" };

const seed = (entries: readonly unknown[]) =>
  window.localStorage.setItem(LIST_STORAGE_KEY, storedList(entries));
const storedNow = () => window.localStorage.getItem(LIST_STORAGE_KEY);

/** A heading and the view, as the page renders them. */
function Page({ children }: { children?: ReactNode }) {
  return (
    <main>
      <h1 id={LIST_HEADING_ID} tabIndex={-1}>
        {LIST_COPY.heading}
      </h1>
      {children ?? <ListView />}
    </main>
  );
}

const rows = () => screen.queryAllByRole("listitem");
const removeButton = (card: string) =>
  screen.getByRole("button", {
    name: LIST_COPY.remove.replace("{card}", card),
  });

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("rows (T15, AC-3)", () => {
  test("each row: the linked name, printing line, finish, price, badge, delta and remove", () => {
    seed([BUY_12, BUY_328, FAIR, INSUFFICIENT]);
    render(<Page />);
    const list = screen.getByRole("list");
    expect(list.tagName).toBe("UL");
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(4);
    const first = items[0];
    const name = within(first).getByRole("link", { name: "Esper Sentinel" });
    expect(name).toHaveAttribute("href", BUY_12.href);
    expect(first).toHaveTextContent("Modern Horizons 2 (MH2) · #12");
    expect(
      within(items[1]).getByText("Modern Horizons 2 (MH2) · #328"),
    ).toBeInTheDocument();
    expect(within(first).getByText("Normal")).toBeInTheDocument();
    expect(within(first).getByText("$33.40")).toBeInTheDocument();
    const badge = within(first).getByText(KIND_LABELS.buy);
    expect([...badge.classList]).toEqual(["mm-rec-badge", "mm-rec-badge--buy"]);
    expect(within(first).getByText("−23%")).toBeInTheDocument();
    expect(
      within(first).getByRole("button", { name: "Remove Esper Sentinel" }),
    ).toBeInTheDocument();
    expect(within(items[2]).getByText(KIND_LABELS.fair)).toHaveClass(
      "mm-rec-badge--fair",
    );
    expect(within(items[2]).getByText("−3%")).toBeInTheDocument();
  });

  test("an insufficient row shows no badge and no delta (Deviation 1)", () => {
    seed([INSUFFICIENT]);
    render(<Page />);
    const [row] = rows();
    expect(row.querySelector(".mm-rec-badge")).toBeNull();
    expect(row.querySelector(".mm-list-delta")).toBeNull();
    expect(within(row).getByText("$50.00")).toBeInTheDocument();
  });

  test("empty storage: the empty line and Check a card to /evaluate, no list", () => {
    render(<Page />);
    expect(
      screen.getByText(LIST_COPY.empty, { exact: false }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: LIST_COPY.emptyCta }),
    ).toHaveAttribute("href", "/evaluate");
    expect(screen.queryByRole("list")).toBeNull();
  });

  test("rows render in stored order and survive a remount (a navigation and back)", () => {
    seed([FAIR, BUY_12]);
    const { unmount } = render(<Page />);
    unmount();
    render(<Page />);
    expect(
      rows().map((r) => r.querySelector("a")?.getAttribute("href")),
    ).toEqual([FAIR.href, BUY_12.href]);
  });
});

describe("staleness and markers (T16, AC-8)", () => {
  const at = (evaluatedAt: string, overrides: Partial<ListEntry> = {}) =>
    ({ ...BUY_12, evaluatedAt, ...overrides }) as ListEntry;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-14T12:00:00.000Z"));
  });

  test("24 h 1 min old: the stale line and Check again to its href", () => {
    seed([at("2026-12-13T11:59:00.000Z")]);
    render(<Page />);
    expect(
      screen.getByText(LIST_COPY.stale, { exact: false }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: LIST_COPY.checkAgain }),
    ).toHaveAttribute("href", BUY_12.href);
  });

  test.each([
    ["exactly 24 h", "2026-12-13T12:00:00.000Z"],
    ["23 h 59 min", "2026-12-13T12:01:00.000Z"],
    ["in the future", "2026-12-15T12:00:00.000Z"],
  ])("%s: not stale", (_name, evaluatedAt) => {
    seed([at(evaluatedAt)]);
    render(<Page />);
    expect(screen.queryByText(LIST_COPY.stale, { exact: false })).toBeNull();
    expect(
      screen.queryByRole("link", { name: LIST_COPY.checkAgain }),
    ).toBeNull();
  });

  test("the clock is read once per mount: two days later nothing changes until a remount", () => {
    seed([at("2026-12-14T11:00:00.000Z")]);
    render(<Page />);
    vi.setSystemTime(new Date("2026-12-16T12:00:00.000Z"));
    act(() => {
      fireEvent.focus(rows()[0]);
    });
    expect(screen.queryByText(LIST_COPY.stale, { exact: false })).toBeNull();
  });

  test("a fallback row says Normal price used; a low-confidence buy says Low confidence; a high one says neither", () => {
    seed([
      at("2026-12-14T11:00:00.000Z", {
        requestedFinish: "foil",
        appliedFinish: "normal",
        printingId: "00000000-0000-4000-8000-000000000001",
      }),
      at("2026-12-14T11:00:00.000Z", {
        confidence: "low",
        printingId: "00000000-0000-4000-8000-000000000002",
      }),
      at("2026-12-14T11:00:00.000Z", {
        printingId: "00000000-0000-4000-8000-000000000003",
      }),
    ]);
    render(<Page />);
    const [fallback, low, high] = rows();
    expect(
      within(fallback).getByText(LIST_COPY.fallbackRow),
    ).toBeInTheDocument();
    expect(within(fallback).getByText("Foil")).toBeInTheDocument();
    expect(within(low).getByText(CONFIDENCE_LABELS.low)).toBeInTheDocument();
    for (const label of Object.values(CONFIDENCE_LABELS)) {
      expect(within(high).queryByText(label)).toBeNull();
    }
    expect(within(high).queryByText(LIST_COPY.fallbackRow)).toBeNull();
  });
});

describe("remove, Undo and focus (T17, AC-9)", () => {
  const named = (card: string, i: number) =>
    entryFixture(i, { cardName: card });
  const A = named("A", 0);
  const B = named("B", 1);
  const C = named("C", 2);
  const names = () => rows().map((r) => r.querySelector("a")?.textContent);
  const status = () => screen.getByRole("status");

  test("remove B: the line with Undo, focus on Remove C; no timer; Undo restores B at index 1 with focus on Remove B", () => {
    vi.useFakeTimers();
    seed([A, B, C]);
    render(<Page />);
    fireEvent.click(removeButton("B"));
    expect(names()).toEqual(["A", "C"]);
    expect(status().textContent).toBe("Removed B.");
    const undo = screen.getByRole("button", { name: LIST_COPY.undo });
    expect(status().contains(undo)).toBe(false);
    expect(document.activeElement).toBe(removeButton("C"));
    act(() => {
      vi.advanceTimersByTime(3_600_000);
    });
    expect(status().textContent).toBe("Removed B.");
    fireEvent.click(undo);
    expect(names()).toEqual(["A", "B", "C"]);
    expect(document.activeElement).toBe(removeButton("B"));
    expect(status().textContent).toBe("");
    expect(screen.queryByRole("button", { name: LIST_COPY.undo })).toBeNull();
    expect(
      JSON.parse(storedNow()!).entries.map((e: ListEntry) => e.cardName),
    ).toEqual(["A", "B", "C"]);
  });

  test("removing the last row focuses the previous one; the only one left focuses the heading", () => {
    seed([A, B, C]);
    render(<Page />);
    fireEvent.click(removeButton("C"));
    expect(document.activeElement).toBe(removeButton("B"));
    fireEvent.click(removeButton("A"));
    expect(document.activeElement).toBe(removeButton("B"));
    fireEvent.click(removeButton("B"));
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: LIST_COPY.heading }),
    );
  });

  test("a second removal replaces the line; Undo restores only the last", () => {
    seed([A, B, C]);
    render(<Page />);
    fireEvent.click(removeButton("A"));
    expect(status().textContent).toBe("Removed A.");
    fireEvent.click(removeButton("B"));
    expect(status().textContent).toBe("Removed B.");
    fireEvent.click(screen.getByRole("button", { name: LIST_COPY.undo }));
    expect(names()).toEqual(["B", "C"]);
  });

  test("a remount (a navigation) shows no line", () => {
    seed([A, B, C]);
    const { unmount } = render(<Page />);
    fireEvent.click(removeButton("B"));
    unmount();
    render(<Page />);
    expect(status().textContent).toBe("");
    expect(screen.queryByRole("button", { name: LIST_COPY.undo })).toBeNull();
  });

  test("Undo at the cap (another tab filled the list) shows the cap message and restores nothing", () => {
    seed([A, B, C]);
    render(<Page />);
    fireEvent.click(removeButton("B"));
    const full = Array.from({ length: 100 }, (_, i) => entryFixture(i + 10));
    act(() => {
      seed(full);
      window.dispatchEvent(
        new StorageEvent("storage", { key: LIST_STORAGE_KEY }),
      );
    });
    fireEvent.click(screen.getByRole("button", { name: LIST_COPY.undo }));
    expect(status().textContent).toBe(LIST_COPY.full);
    expect(JSON.parse(storedNow()!).entries).toHaveLength(100);
    expect(screen.queryByRole("button", { name: LIST_COPY.undo })).toBeNull();
  });

  test("Undo when the entry is back already (added in another tab) changes nothing and focuses its row", () => {
    seed([A, B, C]);
    render(<Page />);
    fireEvent.click(removeButton("B"));
    act(() => {
      listStore.add(B);
    });
    const before = storedNow();
    fireEvent.click(screen.getByRole("button", { name: LIST_COPY.undo }));
    expect(storedNow()).toBe(before);
    expect(names()).toEqual(["A", "C", "B"]);
    expect(document.activeElement).toBe(removeButton("B"));
  });

  test("two same-named rows (mh2 #12 and #328): each removal is announced (PR #41 review A11Y-1)", () => {
    seed([BUY_12, BUY_328, A]);
    render(<Page />);
    const region = status();
    const observer = new MutationObserver(() => {});
    observer.observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    fireEvent.click(
      screen.getAllByRole("button", { name: "Remove Esper Sentinel" })[0],
    );
    expect(observer.takeRecords().length).toBeGreaterThan(0);
    expect(region.textContent).toBe("Removed Esper Sentinel.");
    fireEvent.click(removeButton("Esper Sentinel"));
    expect(observer.takeRecords().length).toBeGreaterThan(0);
    expect(region.textContent).toBe("Removed Esper Sentinel.");
    observer.disconnect();
    expect(names()).toEqual(["A"]);
  });

  test("Undo refused at the cap keeps focus on the list, not the body (PR #41 review A11Y-4)", () => {
    seed([A, B, C]);
    render(<Page />);
    fireEvent.click(removeButton("B"));
    const full = Array.from({ length: 100 }, (_, i) => entryFixture(i + 10));
    act(() => {
      seed(full);
      window.dispatchEvent(
        new StorageEvent("storage", { key: LIST_STORAGE_KEY }),
      );
    });
    const undo = screen.getByRole("button", { name: LIST_COPY.undo });
    undo.focus();
    fireEvent.click(undo);
    expect(status().textContent).toBe(LIST_COPY.full);
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(
      rows()[1].querySelector(".mm-list-remove"),
    );
  });

  test("same-named rows: each remove button is described by its own printing and finish (PR #41 review A11Y-6)", () => {
    seed([BUY_12, BUY_328]);
    render(<Page />);
    const [first, second] = screen.getAllByRole("button", {
      name: "Remove Esper Sentinel",
    });
    expect(first).toHaveAccessibleDescription(
      "Modern Horizons 2 (MH2) · #12 Normal",
    );
    expect(second).toHaveAccessibleDescription(
      "Modern Horizons 2 (MH2) · #328 Normal",
    );
    expect(first).toHaveAccessibleName("Remove Esper Sentinel");
  });

  test("exactly one status region on the page", () => {
    seed([A, B, C]);
    render(<Page />);
    expect(screen.getAllByRole("status")).toHaveLength(1);
    fireEvent.click(removeButton("A"));
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });
});

describe("banners and dropped entries (T18, AC-6)", () => {
  test("storage throwing SecurityError: the session banner above the rows; an add shows the row", () => {
    const deny = () => {
      throw new DOMException("denied", "SecurityError");
    };
    const store = createListStore(
      () => ({ getItem: deny, setItem: deny }),
      () => null,
    );
    render(<Page>{<ListView store={store} />}</Page>);
    const banner = screen.getByRole("note");
    expect(banner).toHaveTextContent(LIST_COPY.sessionOnly);
    act(() => {
      store.add(BUY_12);
    });
    const [row] = rows();
    expect(row).toBeDefined();
    expect(
      banner.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  test("1 valid and 2 invalid stored entries: 1 row and the dropped message once", () => {
    seed([BUY_12, { junk: 1 }, { ...BUY_328, kind: "great" }]);
    render(<Page />);
    expect(rows()).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toBe(
      "2 saved cards could not be read and were removed.",
    );
    expect(
      screen.getAllByText("2 saved cards could not be read and were removed."),
    ).toHaveLength(1);
  });

  test("dropped, then remove, then Undo: the dropped message is not announced again (PR #41 review LP-1, A11Y-2)", () => {
    const A = entryFixture(0, { cardName: "A" });
    seed([A, BUY_12, { junk: 1 }, { ...BUY_328, kind: "great" }]);
    render(<Page />);
    const region = screen.getByRole("status");
    expect(region.textContent).toBe(
      "2 saved cards could not be read and were removed.",
    );
    fireEvent.click(removeButton("A"));
    expect(region.textContent).toBe("Removed A.");
    fireEvent.click(screen.getByRole("button", { name: LIST_COPY.undo }));
    expect(region.textContent).toBe("");
  });

  test("the dropped entries are purged once shown, so a revisit does not announce them again (PR #41 review LP-2)", () => {
    seed([BUY_12, { junk: 1 }, { ...BUY_328, kind: "great" }]);
    const { unmount } = render(<Page />);
    expect(screen.getByRole("status").textContent).toBe(
      "2 saved cards could not be read and were removed.",
    );
    expect(JSON.parse(storedNow()!)).toEqual({
      version: 1,
      entries: [BUY_12],
    });
    unmount();
    render(<Page />);
    expect(rows()).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toBe("");
  });

  test("an unknown version: the empty state, no banner, no dropped message, storage unchanged", () => {
    const raw = '{"version":2,"entries":[{"x":1}]}';
    window.localStorage.setItem(LIST_STORAGE_KEY, raw);
    render(<Page />);
    expect(
      screen.getByText(LIST_COPY.empty, { exact: false }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("");
    expect(storedNow()).toBe(raw);
  });
});

describe("display currency (T19, AC-10)", () => {
  const CAD_ROW = listEntryOf(CAD_EVALUATION);
  const USD_ROW = entryFixture(0, {
    askingPriceCents: 7499,
    typedAmountCents: 7499,
    cardName: "Usd card",
  });
  const prices = () =>
    rows().map((r) => r.querySelector(".mm-list-price")?.textContent);

  test("CAD display with a rate: CA$100.00 as typed, and CA$102.74 for $74.99", () => {
    seed([CAD_ROW, USD_ROW]);
    render(
      <CurrencyProvider currency="cad" rate={RATE}>
        <Page />
      </CurrencyProvider>,
    );
    expect(prices()).toEqual(["CA$100.00", "CA$102.74"]);
  });

  test("USD display: $72.99 for the CAD-typed row and $74.99; the pending rate is never awaited", () => {
    seed([CAD_ROW, USD_ROW]);
    render(
      <CurrencyProvider currency="usd" rate={new Promise(() => {})}>
        <Page />
      </CurrencyProvider>,
    );
    expect(prices()).toEqual(["$72.99", "$74.99"]);
  });

  test("a CAD preference with no usable rate is a USD display: USD amounts", () => {
    seed([CAD_ROW, USD_ROW]);
    render(
      <CurrencyProvider currency="usd" rate={null} rateNotice>
        <Page />
      </CurrencyProvider>,
    );
    expect(prices()).toEqual(["$72.99", "$74.99"]);
  });

  test("outside a provider the rows show USD", () => {
    seed([CAD_ROW]);
    render(<Page />);
    expect(prices()).toEqual(["$72.99"]);
  });
});

describe("hydration (T12, AC-2)", () => {
  test("the server HTML holds no row and no empty line; hydration logs nothing, then 3 rows", async () => {
    seed([BUY_12, BUY_328, FAIR]);
    const html = renderToString(<ListView />);
    expect(html).not.toContain("<li");
    expect(html).not.toContain(LIST_COPY.empty);
    expect(html).not.toContain("(MH2)");
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);
    const error = vi.spyOn(console, "error");
    await act(async () => {
      hydrateRoot(container, <ListView />);
    });
    expect(error).not.toHaveBeenCalled();
    expect(container.querySelectorAll("li")).toHaveLength(3);
    container.remove();
  });
});
