// The list store (S6.1d1, S6.1d3 to S6.1d7; F6 §Store; C4.14, C4.23): a
// small module read through useSyncExternalStore over localStorage key
// LIST_STORAGE_KEY, holding `{ version: 1, entries }`. No Zustand, no
// context provider, no server storage.
//
// Reads. getSnapshot reads the stored string and parses it only when it
// changed, so it returns the same frozen object until a change (no render
// loop). Every read is validated (parseListState): invalid entries are
// dropped and counted, and an unknown version reads as empty and is never
// written by a read, a subscribe or a no-op remove; the first add or restore
// writes `{ version: 1, entries }` over it. A read never writes; the /list
// page calls compact() after it announces dropped entries, so they are
// removed from storage as the ruled message says (PR #41 review LP-2).
//
// Server. getServerSnapshot is a frozen `{ hydrated: false, entries: [] }`:
// F6's "unknown". The server render and the first client render agree (no
// count, no rows, no empty-state line), then React re-renders with the
// client snapshot, with no hydration warning.
//
// Storage unavailable (S6.1d6). A getItem or setItem that throws (storage
// disabled, a sandboxed context, a full quota) switches the store to
// `mode: "memory"` for the rest of the page's life: the list it was about to
// write is kept in memory, the stored value is left as it was, and storage
// events and storage are no longer read, so a stale read never loses it.
//
// Two tabs (S6.1d7). Each mutation is one synchronous read, modify and write
// of the whole value. Browsers give no cross-tab lock for localStorage, so
// when two tabs each read before the other's write lands, the later setItem
// wins and the other tab's change is lost from storage. That tab then gets
// the `storage` event, re-reads and shows what storage holds, so every tab
// converges; the lost add disappears from its count and is one re-add away.
// An event for another key does nothing; a clear() (key null) re-reads.
import { LIST_CAP, LIST_STORAGE_KEY } from "./consts";
import { parseListState, serializeList } from "./parse";
import { sameTuple, type ListEntry, type ListTuple } from "./types";

export type ListMode = "storage" | "memory";

export interface ListSnapshot {
  /** False only for the server snapshot: the list is not known yet. */
  readonly hydrated: boolean;
  readonly entries: readonly ListEntry[];
  /** Stored entries that failed validation on the last read. */
  readonly dropped: number;
  readonly mode: ListMode;
}

export type AddResult = "added" | "updated" | "full";
export type RestoreResult = "restored" | "exists" | "full";

/** The part of Storage the store uses. */
export interface ListStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The part of window the store listens on. */
export interface ListEvents {
  addEventListener(
    type: "storage",
    listener: (event: StorageEvent) => void,
  ): void;
  removeEventListener(
    type: "storage",
    listener: (event: StorageEvent) => void,
  ): void;
}

export interface ListStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): ListSnapshot;
  getServerSnapshot(): ListSnapshot;
  /** Replace a matching tuple in place, else append under the cap. */
  add(entry: ListEntry): AddResult;
  /** Remove the tuple; its old index, or -1 when it was not stored. */
  remove(tuple: ListTuple): number;
  /** Put an entry back at `index` (clamped); refused at the cap. */
  restore(entry: ListEntry, index: number): RestoreResult;
  /**
   * Write a version-1 value back without its dropped entries, so the
   * "could not be read and were removed" message is true and shown once.
   * Returns how many were dropped; writes nothing for a clean list, an
   * unknown version or memory mode.
   */
  compact(): number;
}

const SERVER_SNAPSHOT: ListSnapshot = Object.freeze({
  hydrated: false,
  entries: Object.freeze([]) as readonly ListEntry[],
  dropped: 0,
  mode: "storage",
});

const freeze = (
  entries: readonly ListEntry[],
  dropped: number,
  mode: ListMode,
): ListSnapshot =>
  Object.freeze({
    hydrated: true,
    entries: Object.freeze([...entries]),
    dropped,
    mode,
  });

/**
 * A store over `storage()` (called on every access, since reading
 * window.localStorage itself may throw) and `events()` (null on the server).
 */
export function createListStore(
  storage: () => ListStorage,
  events: () => ListEvents | null,
): ListStore {
  const listeners = new Set<() => void>();
  let mode: ListMode = "storage";
  let memory: readonly ListEntry[] = [];
  let memorySnapshot: ListSnapshot | null = null;
  /** The raw string the cached snapshot was parsed from; undefined: none yet. */
  let cachedRaw: string | null | undefined = undefined;
  let cachedSnapshot: ListSnapshot | null = null;

  const notify = () => {
    for (const listener of [...listeners]) listener();
  };

  const toMemory = (entries: readonly ListEntry[]) => {
    mode = "memory";
    memory = entries;
    memorySnapshot = null;
  };

  /** The stored string, or undefined after switching to memory. */
  const readRaw = (): string | null | undefined => {
    if (mode === "memory") return undefined;
    try {
      return storage().getItem(LIST_STORAGE_KEY);
    } catch {
      toMemory([]);
      return undefined;
    }
  };

  /** The current entries, read fresh (storage) or from memory. */
  const current = (): readonly ListEntry[] => {
    const raw = readRaw();
    return raw === undefined ? memory : parseListState(raw).entries;
  };

  /** Write `next`; a throwing write keeps it in memory instead. */
  const write = (next: readonly ListEntry[]) => {
    if (mode === "memory") {
      memory = next;
      memorySnapshot = null;
    } else {
      try {
        storage().setItem(LIST_STORAGE_KEY, serializeList(next));
      } catch {
        toMemory(next);
      }
    }
    notify();
  };

  const onStorage = (event: StorageEvent) => {
    if (mode === "memory") return;
    if (event.key !== null && event.key !== LIST_STORAGE_KEY) return;
    notify();
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1)
        events()?.addEventListener("storage", onStorage);
      return () => {
        if (!listeners.delete(listener)) return;
        if (listeners.size === 0) {
          events()?.removeEventListener("storage", onStorage);
        }
      };
    },

    getSnapshot() {
      const raw = readRaw();
      if (raw === undefined) {
        memorySnapshot ??= freeze(memory, 0, "memory");
        return memorySnapshot;
      }
      if (cachedSnapshot !== null && raw === cachedRaw) return cachedSnapshot;
      const parsed = parseListState(raw);
      cachedRaw = raw;
      cachedSnapshot = freeze(parsed.entries, parsed.dropped, "storage");
      return cachedSnapshot;
    },

    getServerSnapshot() {
      return SERVER_SNAPSHOT;
    },

    add(entry) {
      const entries = current();
      const at = entries.findIndex((kept) => sameTuple(kept, entry));
      if (at >= 0) {
        write(entries.map((kept, i) => (i === at ? entry : kept)));
        return "updated";
      }
      if (entries.length >= LIST_CAP) return "full";
      write([...entries, entry]);
      return "added";
    },

    remove(tuple) {
      const entries = current();
      const at = entries.findIndex((kept) => sameTuple(kept, tuple));
      if (at < 0) return -1;
      write(entries.filter((_, i) => i !== at));
      return at;
    },

    restore(entry, index) {
      const entries = current();
      if (entries.some((kept) => sameTuple(kept, entry))) return "exists";
      if (entries.length >= LIST_CAP) return "full";
      const at = Math.max(0, Math.min(index, entries.length));
      write([...entries.slice(0, at), entry, ...entries.slice(at)]);
      return "restored";
    },

    compact() {
      const raw = readRaw();
      if (raw === undefined) return 0;
      const parsed = parseListState(raw);
      if (!parsed.known || parsed.dropped === 0) return 0;
      write(parsed.entries);
      return parsed.dropped;
    },
  };
}

/** The app's one store, over this window's localStorage. */
export const listStore: ListStore = createListStore(
  () => window.localStorage,
  () => (typeof window === "undefined" ? null : window),
);
