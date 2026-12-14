"use client";

// F6 W1's browser half (S6.1d8, S6.1d9; AC-1, AC-4, AC-5, AC-6, AC-9):
// "Add to list" beside Share in S7.1's actions row. The entry is built on
// the server from the rendered evaluation (listEntryOf) and arrives as a
// prop; this reads no log context, so no row id can reach storage (C4.01).
// It renders S7.1d18's shape: a `.mm-rec-action` holding the button and one
// `.mm-rec-action-status` region, always rendered and empty until used, so
// the server render and the first client render are the same markup.
//
// A press clears the region (so a repeat is announced again), stores the
// entry and says what happened: added, updated or full, then a "View list"
// link. When the read dropped unreadable entries, or the list lives in
// memory only, the ruled sentence for that follows in the same region
// (Deviation 6); at the cap the press compacts them away first so that
// sentence is true. Not timed: the line stays until the next press or until a
// new evaluation replaces the panel. Focus stays on the button.
import { LIST_COPY } from "@/lib/copy/list";
import { fillListCopy } from "@/lib/list/fill";
import { listStore, type ListStore } from "@/lib/list/store";
import type { ListEntry } from "@/lib/list/types";
import Link from "next/link";
import { useState } from "react";
import { flushSync } from "react-dom";
import "./add-to-list-action.css";

export interface AddToListActionProps {
  /** F6's entry for the rendered evaluation (listEntryOf). */
  readonly entry: ListEntry;
  /** The store; the app's one store unless a test passes its own. */
  readonly store?: ListStore;
}

const MESSAGES = {
  added: LIST_COPY.added,
  updated: LIST_COPY.updated,
  full: LIST_COPY.full,
} as const;

export function AddToListAction({
  entry,
  store = listStore,
}: AddToListActionProps) {
  const [status, setStatus] = useState("");

  function add() {
    // Cleared first, so a repeated result is announced again.
    flushSync(() => setStatus(""));
    const droppedBefore = store.getSnapshot().dropped;
    const result = store.add(entry);
    // An added or updated entry rewrote the list without the unreadable
    // ones. A full list wrote nothing, so compact it here: the "were
    // removed" sentence is then true and not repeated on /list (PR #41
    // Codex review).
    const dropped = result === "full" ? store.compact() : droppedBefore;
    const parts: string[] = [MESSAGES[result]];
    if (dropped > 0)
      parts.push(fillListCopy(LIST_COPY.dropped, { n: dropped }));
    if (store.getSnapshot().mode === "memory")
      parts.push(LIST_COPY.sessionOnly);
    setStatus(parts.join(" "));
  }

  return (
    <div className="mm-rec-action">
      <button type="button" className="mm-list-add-button" onClick={add}>
        {LIST_COPY.add}
      </button>
      <p className="mm-rec-action-status" role="status">
        {status}
        {status !== "" && (
          <>
            {" "}
            <Link className="mm-list-view-link" href="/list">
              {LIST_COPY.viewLink}
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
