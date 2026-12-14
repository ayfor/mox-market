// S6.1 /list rows (T15, AC-3, AC-7), staleness and markers (T16, AC-8),
// remove, Undo and focus (T17, AC-9), banners and dropped entries (T18,
// AC-6), display currency (T19, AC-10) and hydration (T12, AC-2).
// S6.2: the summary panel in the view (T7), hydration (T8), updates (T9),
// the live region (T10) and currency (T11).
import { CurrencyProvider, useCurrency } from "@/components/currency-provider";
import {
  BUY_EVALUATION,
  BUY_EVALUATION_328,
  CAD_EVALUATION,
  entryFixture,
  INSUFFICIENT_EVALUATION,
  listEvaluation,
  storedList,
} from "@/lib/__fixtures__/list-entries";
import {
  CANONICAL,
  EQUAL_FAIR,
  MIXED,
  ONE_WAIT_AND_INSUFFICIENT,
  ONE_WAIT_ONLY,
  OVER_BOUND,
  RATE_13700,
  summaryRow,
} from "@/lib/__fixtures__/list-summary";
import { RECOMMENDATION_DISCLAIMER } from "@/lib/copy/legal";
import { LIST_COPY } from "@/lib/copy/list";
import { CONFIDENCE_LABELS, KIND_LABELS } from "@/lib/copy/result-labels";
import { LIST_HEADING_ID, LIST_STORAGE_KEY } from "@/lib/list/consts";
import { listEntryOf } from "@/lib/list/entry";
import { createListStore, listStore } from "@/lib/list/store";
import type { ListEntry } from "@/lib/list/types";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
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

// --- S6.2 ---------------------------------------------------------------
const CANONICAL_LINES = [
  "5 Buy, 1 Fair, 2 Wait",
  "Asking $312.00 against $338.00 market, 7.7% below",
  "2 Wait cards are $26.00 over market",
];
const summaryLinesShown = () =>
  [...document.querySelectorAll(".mm-list-summary-line")].map(
    (p) => p.textContent,
  );
const panelEl = () => document.querySelector(".mm-list-summary");
const disclaimerEl = () => document.querySelector("p.mm-list-disclaimer");
const follows = (a: Node, b: Node) =>
  (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

describe("the summary in the view (T7, AC-1 to AC-3, AC-5)", () => {
  test("CANONICAL: one labelled panel, its lines, then the disclaimer, then the rows", () => {
    seed(CANONICAL);
    render(<Page />);
    const panels = document.querySelectorAll("section.mm-list-summary");
    expect(panels).toHaveLength(1);
    const panel = panels[0];
    const heading = panel.querySelector("h2")!;
    expect(heading.textContent).toBe("List summary");
    expect(panel.getAttribute("aria-labelledby")).toBe(heading.id);
    expect(summaryLinesShown()).toEqual(CANONICAL_LINES);
    const status = screen.getByRole("status");
    const disclaimer = disclaimerEl()!;
    expect(disclaimer.textContent).toBe(RECOMMENDATION_DISCLAIMER);
    expect(document.querySelectorAll("p.mm-list-disclaimer")).toHaveLength(1);
    const list = screen.getByRole("list");
    expect(follows(status, panel)).toBe(true);
    expect(follows(panel, disclaimer)).toBe(true);
    expect(follows(disclaimer, list)).toBe(true);
    expect(rows()).toHaveLength(8);
  });

  test("MIXED: the fourth line is the coverage line", () => {
    seed(MIXED);
    render(<Page />);
    expect(summaryLinesShown()[3]).toBe("6 of 8 cards priced");
    expect(rows()).toHaveLength(8);
  });

  test("exactly two priced rows (EQUAL_FAIR): the panel, then the disclaimer, then the rows (PR #42 review S62-SPEC-1)", () => {
    seed(EQUAL_FAIR);
    render(<Page />);
    const panel = panelEl()!;
    expect(panel).not.toBeNull();
    expect(summaryLinesShown()).toEqual([
      "0 Buy, 2 Fair, 0 Wait",
      "Asking $80.00, equal to market",
    ]);
    const disclaimer = disclaimerEl()!;
    expect(document.querySelectorAll("p.mm-list-disclaimer")).toHaveLength(1);
    expect(follows(panel, disclaimer)).toBe(true);
    expect(follows(disclaimer, screen.getByRole("list"))).toBe(true);
  });

  test("two priced rows and one insufficient row: the panel with 2 of 3 cards priced (PR #42 review S62-SPEC-1)", () => {
    seed([...ONE_WAIT_AND_INSUFFICIENT, summaryRow(2, "buy", 3340, 4360)]);
    render(<Page />);
    expect(panelEl()).not.toBeNull();
    expect(summaryLinesShown().at(-1)).toBe("2 of 3 cards priced");
    expect(rows()).toHaveLength(3);
  });

  test.each<[string, readonly unknown[]]>([
    ["CANONICAL", CANONICAL],
    ["ONE_WAIT_ONLY", ONE_WAIT_ONLY],
  ])(
    "%s: the rows list is named by the page heading, not the panel's h2 (PR #42 review A11Y-1)",
    (_name, entries) => {
      seed(entries);
      render(<Page />);
      const list = screen.getByRole("list", { name: LIST_COPY.heading });
      expect(list).toHaveClass("mm-list-rows");
      expect(list).toHaveAttribute("aria-labelledby", LIST_HEADING_ID);
    },
  );

  test.each<[string, readonly unknown[]]>([
    ["ONE_WAIT_ONLY", ONE_WAIT_ONLY],
    ["one Wait and one insufficient row", ONE_WAIT_AND_INSUFFICIENT],
    ["a single buy row", [summaryRow(0, "buy", 3340, 4360)]],
  ])("%s: no panel, the disclaimer after the rows", (_name, entries) => {
    seed(entries);
    render(<Page />);
    expect(panelEl()).toBeNull();
    const disclaimer = disclaimerEl()!;
    expect(disclaimer.textContent).toBe(RECOMMENDATION_DISCLAIMER);
    expect(follows(screen.getByRole("list"), disclaimer)).toBe(true);
  });

  test("the empty list: no panel, the disclaimer after the empty state", () => {
    render(<Page />);
    expect(panelEl()).toBeNull();
    const empty = document.querySelector(".mm-list-empty")!;
    expect(follows(empty, disclaimerEl()!)).toBe(true);
  });

  test("OVER_BOUND: no panel, both rows, no console.error", () => {
    const error = vi.spyOn(console, "error");
    seed(OVER_BOUND);
    render(<Page />);
    expect(panelEl()).toBeNull();
    expect(rows()).toHaveLength(2);
    expect(disclaimerEl()).not.toBeNull();
    expect(error).not.toHaveBeenCalled();
  });
});

describe("summary hydration (T8, AC-3)", () => {
  test("the server HTML holds no panel, no disclaimer and no row; hydration logs nothing; all arrive in one commit", async () => {
    seed(CANONICAL);
    const html = renderToString(<ListView />);
    expect(html).not.toContain("mm-list-summary");
    expect(html).not.toContain("mm-list-disclaimer");
    expect(html).not.toContain("<li");
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);
    const batches: { panel: boolean; row: boolean; disclaimer: boolean }[] = [];
    const observer = new MutationObserver((records) => {
      const added = records.flatMap((r) => [...r.addedNodes]);
      const has = (selector: string) =>
        added.some(
          (n) =>
            n instanceof Element &&
            (n.matches(selector) || n.querySelector(selector) !== null),
        );
      batches.push({
        panel: has(".mm-list-summary"),
        row: has(".mm-list-row"),
        disclaimer: has(".mm-list-disclaimer"),
      });
    });
    observer.observe(container, { childList: true, subtree: true });
    const error = vi.spyOn(console, "error");
    await act(async () => {
      hydrateRoot(container, <ListView />);
    });
    await new Promise((r) => setTimeout(r, 0));
    observer.disconnect();
    expect(error).not.toHaveBeenCalled();
    const arrivals = batches.filter((b) => b.panel || b.row || b.disclaimer);
    expect(arrivals).toEqual([{ panel: true, row: true, disclaimer: true }]);
    expect(container.querySelectorAll("li")).toHaveLength(8);
    container.remove();
  });
});

describe("summary updates (T9, AC-6)", () => {
  test("remove, Undo, remove both Wait rows, trim to one priced row, an outside add and another tab: no fetch", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    try {
      seed(CANONICAL);
      render(<Page />);
      expect(summaryLinesShown()).toEqual(CANONICAL_LINES);
      const waitRemoves = () =>
        rows()
          .filter((r) => r.getAttribute("data-kind") === "wait")
          .map((r) => r.querySelector<HTMLButtonElement>(".mm-list-remove")!);

      fireEvent.click(waitRemoves()[0]);
      expect(summaryLinesShown()).toEqual([
        "5 Buy, 1 Fair, 1 Wait",
        "Asking $259.00 against $298.00 market, 13.1% below",
        "1 Wait card is $13.00 over market",
      ]);

      fireEvent.click(screen.getByRole("button", { name: LIST_COPY.undo }));
      expect(summaryLinesShown()).toEqual(CANONICAL_LINES);

      fireEvent.click(waitRemoves()[0]);
      fireEvent.click(waitRemoves()[0]);
      expect(summaryLinesShown()).toEqual([
        "5 Buy, 1 Fair, 0 Wait",
        "Asking $206.00 against $258.00 market, 20.2% below",
      ]);

      const outside = summaryRow(50, "buy", 1000, 2000);
      act(() => {
        listStore.add(outside);
      });
      expect(summaryLinesShown()[0]).toBe("6 Buy, 1 Fair, 0 Wait");

      while (rows().length > 1) {
        fireEvent.click(rows()[0].querySelector(".mm-list-remove")!);
      }
      expect(panelEl()).toBeNull();
      expect(follows(screen.getByRole("list"), disclaimerEl()!)).toBe(true);

      act(() => {
        seed(MIXED);
        window.dispatchEvent(
          new StorageEvent("storage", { key: LIST_STORAGE_KEY }),
        );
      });
      expect(summaryLinesShown()[3]).toBe("6 of 8 cards priced");
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("the live region (T10, AC-6)", () => {
  test("each removal announces only Removed {card}.; the panel and its ancestors are not live", () => {
    seed(CANONICAL);
    render(<Page />);
    const panel = panelEl()!;
    for (
      let el: Element | null = panel;
      el !== null && !el.classList.contains("mm-list");
      el = el.parentElement
    ) {
      for (const role of ["status", "alert", "log"]) {
        expect(el.getAttribute("role")).not.toBe(role);
      }
      expect(el.hasAttribute("aria-live")).toBe(false);
    }
    for (const el of panel.querySelectorAll("*")) {
      expect(el.hasAttribute("role")).toBe(false);
      expect(el.hasAttribute("aria-live")).toBe(false);
    }
    fireEvent.click(rows()[0].querySelector(".mm-list-remove")!);
    expect(screen.getByRole("status").textContent).toBe("Removed Card 0.");
    fireEvent.click(rows()[0].querySelector(".mm-list-remove")!);
    expect(screen.getByRole("status").textContent).toBe("Removed Card 1.");
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });
});

describe("summary currency in the view (T11, AC-7)", () => {
  const totalsShown = () => summaryLinesShown()[1];

  test("CAD with a rate: the totals and premium converted once", () => {
    seed(CANONICAL);
    render(
      <CurrencyProvider currency="cad" rate={RATE_13700}>
        <Page />
      </CurrencyProvider>,
    );
    expect(totalsShown()).toBe(
      "Asking CA$427.44 against CA$463.06 market, 7.7% below",
    );
    expect(summaryLinesShown()[2]).toBe(
      "2 Wait cards are CA$35.62 over market",
    );
  });

  test("a CAD preference with no usable rate: the USD lines", () => {
    seed(CANONICAL);
    render(
      <CurrencyProvider currency="usd" rate={null} rateNotice>
        <Page />
      </CurrencyProvider>,
    );
    expect(summaryLinesShown()).toEqual(CANONICAL_LINES);
  });

  function Switch() {
    const { setCurrency } = useCurrency();
    return (
      <button type="button" onClick={() => setCurrency("cad")}>
        to CAD
      </button>
    );
  }

  test.each<[string, typeof RATE_13700 | null, string]>([
    [
      "a rate",
      RATE_13700,
      "Asking CA$427.44 against CA$463.06 market, 7.7% below",
    ],
    ["null", null, "Asking $312.00 against $338.00 market, 7.7% below"],
  ])(
    "USD with a pending rate renders USD without suspending; an in-place switch to CAD with the rate resolving to %s",
    async (_name, settled, expected) => {
      seed(CANONICAL);
      let settle!: (rate: typeof RATE_13700 | null) => void;
      const rate = new Promise<typeof RATE_13700 | null>((r) => (settle = r));
      render(
        <CurrencyProvider currency="usd" rate={rate}>
          <Switch />
          <Page />
        </CurrencyProvider>,
      );
      expect(summaryLinesShown()).toEqual(CANONICAL_LINES);
      fireEvent.click(screen.getByRole("button", { name: "to CAD" }));
      expect(totalsShown()).toBe(
        "Asking $312.00 against $338.00 market, 7.7% below",
      );
      await act(async () => {
        settle(settled);
        await rate;
      });
      // React reveals a settled boundary after its fallback throttle.
      await waitFor(() => expect(totalsShown()).toBe(expected));
    },
  );
});
