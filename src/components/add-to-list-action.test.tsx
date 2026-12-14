// S6.1 T8 (AC-1, AC-4, AC-5, AC-6, AC-9; S6.1d8, S6.1d9) and T2 (a)
// (AC-1; C4.01): the Add action renders the same markup on the server and
// on the first client render, owns one polite region, says what an add did
// with a "View list" link and no timer, and stores no log row id.
import { ResultView } from "@/app/[card]/result-view";
import {
  BUY_EVALUATION,
  entryFixture,
  storedList,
} from "@/lib/__fixtures__/list-entries";
import { LIST_COPY } from "@/lib/copy/list";
import { SHARE_COPY } from "@/lib/copy/share";
import { LIST_STORAGE_KEY } from "@/lib/list/consts";
import { listEntryOf } from "@/lib/list/entry";
import { createListStore, type ListStorage } from "@/lib/list/store";
import { consumerMarkerKey } from "@/lib/submit-marker";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { AddToListAction } from "./add-to-list-action";
import { ResultActions } from "./result-actions";
import { ShareAction } from "./share-action";

const ROW_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams("price=33.40"),
  usePathname: () => "/Esper%20Sentinel",
}));
vi.mock("@/app/[card]/actions", () => ({
  logRecommendation: vi.fn(async () => ({ rowId: ROW_ID })),
}));

const ENTRY = listEntryOf(BUY_EVALUATION, "Esper Sentinel");
const addButton = () => screen.getByRole("button", { name: LIST_COPY.add });
const statusOf = (button: HTMLElement) =>
  button.parentElement!.querySelector<HTMLElement>('[role="status"]')!;

beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe("hydration (T8)", () => {
  test("the server HTML hydrates with no warning and no change", async () => {
    const tree = (
      <ResultActions>
        <ShareAction href={ENTRY.href} />
        <AddToListAction entry={ENTRY} />
      </ResultActions>
    );
    const html = renderToString(tree);
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);
    const error = vi.spyOn(console, "error");
    await act(async () => {
      hydrateRoot(container, tree);
    });
    expect(error).not.toHaveBeenCalled();
    expect(container.innerHTML).toBe(html);
    container.remove();
  });
});

describe("the status region (T8)", () => {
  test("exactly one status region in the action, empty before a press", () => {
    render(<AddToListAction entry={ENTRY} />);
    const regions = screen.getAllByRole("status");
    expect(regions).toHaveLength(1);
    expect(regions[0]).toHaveClass("mm-rec-action-status");
    expect(regions[0].parentElement).toHaveClass("mm-rec-action");
    expect(regions[0].textContent).toBe("");
    expect(addButton()).toHaveClass("mm-list-add-button");
  });

  test("added: the message, then View list to /list; focus stays; still there 10 minutes on", () => {
    vi.useFakeTimers();
    render(<AddToListAction entry={ENTRY} />);
    addButton().focus();
    fireEvent.click(addButton());
    const status = statusOf(addButton());
    expect(status.textContent).toBe(`${LIST_COPY.added} ${LIST_COPY.viewLink}`);
    const link = within(status).getByRole("link", { name: LIST_COPY.viewLink });
    expect(link).toHaveAttribute("href", "/list");
    expect(document.activeElement).toBe(addButton());
    act(() => {
      vi.advanceTimersByTime(10 * 60_000);
    });
    expect(status.textContent).toBe(`${LIST_COPY.added} ${LIST_COPY.viewLink}`);
    expect(JSON.parse(window.localStorage.getItem(LIST_STORAGE_KEY)!)).toEqual({
      version: 1,
      entries: [ENTRY],
    });
  });

  test("a second press clears the region first, then says Updated", () => {
    const base = createListStore(
      () => window.localStorage,
      () => window,
    );
    const seen: string[] = [];
    const store = {
      ...base,
      add: (entry: typeof ENTRY) => {
        seen.push(screen.getByRole("status").textContent ?? "");
        return base.add(entry);
      },
    };
    render(<AddToListAction entry={ENTRY} store={store} />);
    fireEvent.click(addButton());
    fireEvent.click(addButton());
    expect(seen).toEqual(["", ""]);
    expect(statusOf(addButton()).textContent).toBe(
      `${LIST_COPY.updated} ${LIST_COPY.viewLink}`,
    );
  });

  test("at the cap: the full message and View list; nothing written", () => {
    const hundred = storedList(
      Array.from({ length: 100 }, (_, i) => entryFixture(i)),
    );
    window.localStorage.setItem(LIST_STORAGE_KEY, hundred);
    render(<AddToListAction entry={ENTRY} />);
    fireEvent.click(addButton());
    const status = statusOf(addButton());
    expect(status.textContent).toBe(`${LIST_COPY.full} ${LIST_COPY.viewLink}`);
    expect(within(status).getByRole("link")).toHaveAttribute("href", "/list");
    expect(window.localStorage.getItem(LIST_STORAGE_KEY)).toBe(hundred);
  });

  test("two unreadable stored entries: the first add says so after Added", () => {
    window.localStorage.setItem(
      LIST_STORAGE_KEY,
      storedList([{ junk: 1 }, "x"]),
    );
    render(<AddToListAction entry={ENTRY} />);
    fireEvent.click(addButton());
    expect(statusOf(addButton()).textContent).toBe(
      `Added to your list. 2 saved cards could not be read and were removed. ${LIST_COPY.viewLink}`,
    );
  });

  test("at the cap with unreadable entries: they are removed, said once, and the 100 kept", () => {
    const valid = Array.from({ length: 100 }, (_, i) => entryFixture(i));
    window.localStorage.setItem(
      LIST_STORAGE_KEY,
      storedList([...valid, { junk: 1 }]),
    );
    render(<AddToListAction entry={ENTRY} />);
    fireEvent.click(addButton());
    expect(statusOf(addButton()).textContent).toBe(
      `${LIST_COPY.full} 1 saved cards could not be read and were removed. ${LIST_COPY.viewLink}`,
    );
    expect(window.localStorage.getItem(LIST_STORAGE_KEY)).toBe(
      storedList(valid),
    );
    fireEvent.click(addButton());
    expect(statusOf(addButton()).textContent).toBe(
      `${LIST_COPY.full} ${LIST_COPY.viewLink}`,
    );
  });

  test("memory mode: Added, then the session-only sentence", () => {
    const deny = () => {
      throw new DOMException("denied", "SecurityError");
    };
    const storage: ListStorage = { getItem: deny, setItem: deny };
    const store = createListStore(
      () => storage,
      () => null,
    );
    render(<AddToListAction entry={ENTRY} store={store} />);
    fireEvent.click(addButton());
    expect(statusOf(addButton()).textContent).toBe(
      `Added to your list. This list will not be saved after you close this tab. ${LIST_COPY.viewLink}`,
    );
    expect(store.getSnapshot().entries).toEqual([ENTRY]);
  });
});

describe("no log row id in storage (T2 a, C4.01)", () => {
  test("a logged result's Add stores the sixteen fields and never the row id", async () => {
    window.sessionStorage.setItem(consumerMarkerKey(window.location), "marker");
    await act(async () => {
      render(
        <ResultView
          evaluation={BUY_EVALUATION}
          query={{
            card: "Esper Sentinel",
            askingPriceCents: 3340,
            finish: "normal",
          }}
        />,
      );
    });
    // The log settled: the panel is in S5.2's "logged" state with ROW_ID.
    const { logRecommendation } = await import("@/app/[card]/actions");
    expect(logRecommendation).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: SHARE_COPY.button }),
    ).toBeVisible();
    fireEvent.click(addButton());
    const raw = window.localStorage.getItem(LIST_STORAGE_KEY)!;
    expect(raw).not.toContain(ROW_ID);
    expect(raw).not.toMatch(/rowId/i);
    const [entry] = JSON.parse(raw).entries;
    expect(Object.keys(entry)).toHaveLength(16);
    expect(entry).toEqual(ENTRY);
  });
});
