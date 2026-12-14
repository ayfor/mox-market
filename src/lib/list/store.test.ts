// @vitest-environment jsdom
// S6.1 T4 to T7 (AC-4 to AC-7; S6.1d1, S6.1d3 to S6.1d7): the list store
// over a fake storage and a fresh event target per test.
import {
  BUY_EVALUATION,
  BUY_EVALUATION_328,
  entryFixture,
  listEvaluation,
  storedList,
} from "@/lib/__fixtures__/list-entries";
import { describe, expect, test, vi } from "vitest";
import { LIST_STORAGE_KEY } from "./consts";
import { listEntryOf } from "./entry";
import { createListStore, type ListEvents, type ListStorage } from "./store";
import { tupleOf } from "./types";

/** A Map-backed storage with spies. */
function fakeStorage(initial: string | null = null) {
  const map = new Map<string, string>();
  if (initial !== null) map.set(LIST_STORAGE_KEY, initial);
  const storage = {
    getItem: vi.fn((key: string) => map.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      map.set(key, value);
    }),
    map,
  };
  return storage;
}

function newStore(
  storage: ListStorage,
  events: ListEvents = new EventTarget() as unknown as ListEvents,
) {
  return {
    store: createListStore(
      () => storage,
      () => events,
    ),
    events,
  };
}

const ENTRY_12 = listEntryOf(BUY_EVALUATION);
const ENTRY_328 = listEntryOf(BUY_EVALUATION_328);
const HOUR_LATER = new Date("2026-12-13T13:00:00.000Z");
const stored = (storage: ReturnType<typeof fakeStorage>) =>
  JSON.parse(storage.map.get(LIST_STORAGE_KEY)!);

describe("add and replace (T4, AC-4)", () => {
  test("added, then mh2 #12 and #328 stay separate, a re-add replaces in place", () => {
    const storage = fakeStorage();
    const { store } = newStore(storage);
    expect(store.add(ENTRY_12)).toBe("added");
    expect(storage.map.get(LIST_STORAGE_KEY)).toBe(
      JSON.stringify({ version: 1, entries: [ENTRY_12] }),
    );
    expect(store.add(ENTRY_328)).toBe("added");
    expect(store.getSnapshot().entries).toEqual([ENTRY_12, ENTRY_328]);

    const fresh = listEntryOf(listEvaluation({ now: HOUR_LATER }));
    expect(store.add(fresh)).toBe("updated");
    const entries = store.getSnapshot().entries;
    expect(entries).toHaveLength(2);
    expect(entries[0].evaluatedAt).toBe("2026-12-13T13:00:00.000Z");
    expect(entries[1]).toEqual(ENTRY_328);

    expect(
      store.add(listEntryOf(listEvaluation({ askingPriceCents: 3341 }))),
    ).toBe("added");
    expect(
      store.add(listEntryOf(listEvaluation({ requestedFinish: "foil" }))),
    ).toBe("added");
    expect(store.getSnapshot().entries).toHaveLength(4);
  });
});

describe("the cap (T5, AC-5)", () => {
  const hundred = () => Array.from({ length: 100 }, (_, i) => entryFixture(i));

  test("a new tuple at 100 is refused and nothing is written; a replace succeeds; a removal re-enables adds", () => {
    const storage = fakeStorage(storedList(hundred()));
    const { store } = newStore(storage);
    const before = storage.map.get(LIST_STORAGE_KEY);
    expect(store.add(entryFixture(100))).toBe("full");
    expect(storage.map.get(LIST_STORAGE_KEY)).toBe(before);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(store.getSnapshot().entries).toHaveLength(100);

    expect(
      store.add(entryFixture(5, { evaluatedAt: HOUR_LATER.toISOString() })),
    ).toBe("updated");
    expect(stored(storage).entries[5].evaluatedAt).toBe(
      HOUR_LATER.toISOString(),
    );

    expect(store.remove(tupleOf(entryFixture(0)))).toBe(0);
    expect(store.add(entryFixture(100))).toBe("added");
    expect(store.getSnapshot().entries).toHaveLength(100);
    expect(store.restore(entryFixture(0), 0)).toBe("full");
  });
});

describe("storage unavailable and quota (T6, AC-6)", () => {
  test("getItem and setItem throwing SecurityError: memory mode, no throw; a second subscriber sees the add", () => {
    const deny = () => {
      throw new DOMException("denied", "SecurityError");
    };
    const storage = { getItem: vi.fn(deny), setItem: vi.fn(deny) };
    const { store } = newStore(storage);
    expect(store.getSnapshot()).toMatchObject({
      hydrated: true,
      mode: "memory",
      entries: [],
    });
    const a = vi.fn();
    const b = vi.fn();
    store.subscribe(a);
    store.subscribe(b);
    expect(store.add(ENTRY_12)).toBe("added");
    expect(store.getSnapshot().entries).toEqual([ENTRY_12]);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  test("window.localStorage itself throwing on access: memory mode", () => {
    const store = createListStore(
      () => {
        throw new DOMException("denied", "SecurityError");
      },
      () => null,
    );
    expect(store.getSnapshot().mode).toBe("memory");
    expect(store.add(ENTRY_12)).toBe("added");
    expect(store.getSnapshot().entries).toEqual([ENTRY_12]);
  });

  test("quota on the second write: both entries kept in memory, storage unchanged, a later storage event ignored", () => {
    const storage = fakeStorage();
    const { store, events } = newStore(storage);
    expect(store.add(ENTRY_12)).toBe("added");
    const one = storage.map.get(LIST_STORAGE_KEY);
    storage.setItem.mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    const listener = vi.fn();
    store.subscribe(listener);
    expect(store.add(ENTRY_328)).toBe("added");
    expect(store.getSnapshot()).toMatchObject({
      mode: "memory",
      entries: [ENTRY_12, ENTRY_328],
    });
    expect(storage.map.get(LIST_STORAGE_KEY)).toBe(one);
    listener.mockClear();
    storage.map.set(LIST_STORAGE_KEY, storedList([]));
    (events as unknown as EventTarget).dispatchEvent(
      new StorageEvent("storage", { key: LIST_STORAGE_KEY }),
    );
    expect(listener).not.toHaveBeenCalled();
    expect(store.getSnapshot().entries).toEqual([ENTRY_12, ENTRY_328]);
  });

  test("an unknown version reads as empty and is not written until an add", () => {
    const raw = '{"version":2,"entries":[]}';
    const storage = fakeStorage(raw);
    const { store } = newStore(storage);
    expect(store.getSnapshot().entries).toEqual([]);
    expect(storage.getItem).toHaveBeenCalled();
    const unsubscribe = store.subscribe(() => {});
    expect(store.remove(tupleOf(ENTRY_12))).toBe(-1);
    unsubscribe();
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.map.get(LIST_STORAGE_KEY)).toBe(raw);
    expect(store.add(ENTRY_12)).toBe("added");
    expect(storage.map.get(LIST_STORAGE_KEY)).toBe(
      JSON.stringify({ version: 1, entries: [ENTRY_12] }),
    );
  });

  test("invalid stored entries are counted in the snapshot and cleaned by the next write", () => {
    const storage = fakeStorage(storedList([ENTRY_12, { junk: 1 }, "x"]));
    const { store } = newStore(storage);
    expect(store.getSnapshot()).toMatchObject({
      entries: [ENTRY_12],
      dropped: 2,
    });
    expect(storage.setItem).not.toHaveBeenCalled();
    store.add(ENTRY_328);
    expect(store.getSnapshot()).toMatchObject({
      entries: [ENTRY_12, ENTRY_328],
      dropped: 0,
    });
  });

  test("compact (PR #41 review LP-2): writes the cleaned list once and returns the dropped count; a clean list, an unknown version and memory mode write nothing", () => {
    const storage = fakeStorage(storedList([ENTRY_12, { junk: 1 }, "x"]));
    const { store } = newStore(storage);
    const listener = vi.fn();
    store.subscribe(listener);
    expect(store.compact()).toBe(2);
    expect(storage.map.get(LIST_STORAGE_KEY)).toBe(
      JSON.stringify({ version: 1, entries: [ENTRY_12] }),
    );
    expect(store.getSnapshot()).toMatchObject({
      entries: [ENTRY_12],
      dropped: 0,
    });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.compact()).toBe(0);
    expect(storage.setItem).toHaveBeenCalledTimes(1);

    const raw = '{"version":2,"entries":[{"x":1}]}';
    const unknown = fakeStorage(raw);
    expect(newStore(unknown).store.compact()).toBe(0);
    expect(unknown.setItem).not.toHaveBeenCalled();
    expect(unknown.map.get(LIST_STORAGE_KEY)).toBe(raw);

    const deny = () => {
      throw new DOMException("denied", "SecurityError");
    };
    const memory = newStore({ getItem: deny, setItem: deny }).store;
    expect(memory.compact()).toBe(0);
  });
});

describe("cross-tab and snapshots (T7, AC-7)", () => {
  test("a storage event for the key notifies once and the snapshot follows; another key does nothing; a clear re-reads", () => {
    const storage = fakeStorage();
    const { store, events } = newStore(storage);
    const target = events as unknown as EventTarget;
    const listener = vi.fn();
    store.subscribe(listener);
    expect(store.getSnapshot().entries).toEqual([]);
    storage.map.set(LIST_STORAGE_KEY, storedList([ENTRY_12, ENTRY_328]));
    target.dispatchEvent(
      new StorageEvent("storage", { key: LIST_STORAGE_KEY }),
    );
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().entries).toHaveLength(2);

    listener.mockClear();
    target.dispatchEvent(new StorageEvent("storage", { key: "other" }));
    expect(listener).not.toHaveBeenCalled();

    storage.map.delete(LIST_STORAGE_KEY);
    target.dispatchEvent(new StorageEvent("storage", { key: null }));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().entries).toEqual([]);
  });

  test("the storage listener is added on the first subscriber and removed after the last", () => {
    const events = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    const { store } = newStore(fakeStorage(), events);
    const offA = store.subscribe(() => {});
    const offB = store.subscribe(() => {});
    expect(events.addEventListener).toHaveBeenCalledTimes(1);
    offA();
    expect(events.removeEventListener).not.toHaveBeenCalled();
    offB();
    expect(events.removeEventListener).toHaveBeenCalledTimes(1);
  });

  test("two tabs writing at once (S6.1d7): the last writer wins, then the other tab converges on the storage event", () => {
    const shared = fakeStorage(storedList([ENTRY_12]));
    const eventsA = new EventTarget();
    // Tab B read the one-entry list before A's write landed: its next read
    // returns that stale value once, as a second process would.
    const staleRaw = shared.map.get(LIST_STORAGE_KEY)!;
    let staleOnce = true;
    const storageB: ListStorage = {
      getItem: (key) => {
        if (staleOnce) {
          staleOnce = false;
          return staleRaw;
        }
        return shared.getItem(key);
      },
      setItem: (key, value) => shared.setItem(key, value),
    };
    const a = createListStore(
      () => shared,
      () => eventsA as unknown as ListEvents,
    );
    const b = createListStore(
      () => storageB,
      () => null,
    );
    a.subscribe(() => {});
    const x = entryFixture(1);
    const y = entryFixture(2);
    expect(a.add(x)).toBe("added");
    expect(b.add(y)).toBe("added");
    // B's write wins: X is lost from storage.
    expect(stored(shared).entries).toEqual([ENTRY_12, y]);
    eventsA.dispatchEvent(
      new StorageEvent("storage", { key: LIST_STORAGE_KEY }),
    );
    expect(a.getSnapshot().entries).toEqual(b.getSnapshot().entries);
    expect(a.getSnapshot().entries).toEqual([ENTRY_12, y]);
  });

  test("getSnapshot is stable until a change; getServerSnapshot is the frozen unknown list", () => {
    const { store } = newStore(fakeStorage(storedList([ENTRY_12])));
    const first = store.getSnapshot();
    expect(store.getSnapshot()).toBe(first);
    expect(Object.isFrozen(first)).toBe(true);
    store.add(ENTRY_328);
    expect(store.getSnapshot()).not.toBe(first);
    const server = store.getServerSnapshot();
    expect(server).toEqual({
      hydrated: false,
      entries: [],
      dropped: 0,
      mode: "storage",
    });
    expect(store.getServerSnapshot()).toBe(server);
    expect(Object.isFrozen(server)).toBe(true);
  });

  test("restore puts an entry back at its index, clamped; an entry already stored changes nothing", () => {
    const storage = fakeStorage(
      storedList([entryFixture(0), entryFixture(1), entryFixture(2)]),
    );
    const { store } = newStore(storage);
    expect(store.remove(tupleOf(entryFixture(1)))).toBe(1);
    expect(store.restore(entryFixture(1), 1)).toBe("restored");
    expect(store.getSnapshot().entries.map((e) => e.cardName)).toEqual([
      "Card 0",
      "Card 1",
      "Card 2",
    ]);
    storage.setItem.mockClear();
    expect(store.restore(entryFixture(1), 0)).toBe("exists");
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(store.restore(entryFixture(9), 99)).toBe("restored");
    expect(store.getSnapshot().entries.at(-1)?.cardName).toBe("Card 9");
  });
});
