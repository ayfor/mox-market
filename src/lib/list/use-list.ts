"use client";

// The list store as React state (S6.1d1): useSyncExternalStore with the
// store's frozen server snapshot, so the server render and the first client
// render agree and the client snapshot follows hydration.
import { useSyncExternalStore } from "react";
import { listStore, type ListSnapshot, type ListStore } from "./store";

export function useListSnapshot(store: ListStore = listStore): ListSnapshot {
  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );
}
