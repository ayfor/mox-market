"use client";

// The /list page's client half (S6.1d9, S6.1d12 to S6.1d16; F6 W2; AC-3,
// AC-6, AC-8, AC-9, AC-10). It renders stored entries only: no Scryfall
// call, no evaluation, no request of its own. The kinds it shows were
// computed on the server when each entry was added; nothing here computes
// one.
//
// Hydration. The store's server snapshot is "not read yet", so the server
// HTML and the first client render hold no row, no empty-state line and no
// banner; the client snapshot follows with no hydration warning. The rows'
// clock is read once, when the rows first mount after hydration, so it can
// never cause a mismatch.
//
// One polite region. One `p role="status"` carries the remove, dropped and
// cap (from Undo) messages; the Undo button sits beside it, outside it. A
// removal's line stays until the next removal or a navigation (this
// component unmounting): no timer (C4 ruling 8 = A, WCAG 2.2.1).
//
// Focus. After a removal, the remove button now at the removed index, else
// the one before it, else the page heading; after Undo, the restored row's.
//
// The summary (S6.2d9 to S6.2d12; F6 §UI). After hydration, from the same
// snapshot and in the same commit as the rows: the summary panel, then the
// recommendation disclaimer, then the rows, when two or more rows are
// priced; otherwise the rows (or the empty state), then the disclaimer. The
// aggregate is recomputed from each new snapshot (add, remove, Undo, another
// tab), with no network. The panel is not announced: the status region
// carries only its own messages (S6.2d12).
import { useCurrency, type RateSource } from "@/components/currency-provider";
import { RECOMMENDATION_DISCLAIMER } from "@/lib/copy/legal";
import { LIST_COPY } from "@/lib/copy/list";
import { CONFIDENCE_LABELS, KIND_LABELS } from "@/lib/copy/result-labels";
import type { UsableRate } from "@/lib/currency/consts";
import { formatMoney } from "@/lib/currency/money";
import { aggregate } from "@/lib/list/aggregate";
import { LIST_HEADING_ID, LIST_STALE_HOURS } from "@/lib/list/consts";
import { fillListCopy, printingLineOf } from "@/lib/list/fill";
import { needsRate, rowPrice, wholePct } from "@/lib/list/money";
import { listStore, type ListStore } from "@/lib/list/store";
import {
  sameTuple,
  tupleOf,
  type ListEntry,
  type ListTuple,
} from "@/lib/list/types";
import { useListSnapshot } from "@/lib/list/use-list";
import { FINISH_LABELS } from "@/lib/recommendation/ui-copy";
import Link from "next/link";
import {
  Suspense,
  use,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { ListSummary } from "./list-summary";

/** The panel needs at least this many priced rows (F6 §Aggregate, AC-3). */
const SUMMARY_MIN_PRICED = 2;

const HOUR_MS = 3_600_000;

/** True when `evaluatedAt` is more than LIST_STALE_HOURS before `now` (S6.1d14). */
export function isStale(evaluatedAt: string, now: number): boolean {
  return now - Date.parse(evaluatedAt) > LIST_STALE_HOURS * HOUR_MS;
}

const isThenable = (rate: RateSource): rate is Promise<UsableRate | null> =>
  rate !== null && typeof (rate as { then?: unknown }).then === "function";

/**
 * The row's asking price in the page's display currency (S6.1d16). The
 * rate is read only for a USD-typed row on a CAD display, so a USD page
 * never waits on the streamed rate.
 */
function RowPrice({ entry }: { entry: ListEntry }) {
  const { currency, rate } = useCurrency();
  const usable = needsRate(entry, currency)
    ? isThenable(rate)
      ? use(rate)
      : rate
    : null;
  return <>{rowPrice(entry, currency, usable)}</>;
}

function Row({
  entry,
  now,
  onRemove,
}: {
  entry: ListEntry;
  now: number;
  onRemove: (entry: ListEntry) => void;
}) {
  const priced = entry.kind !== "insufficient_data";
  const stale = isStale(entry.evaluatedAt, now);
  // Rows of one card (two printings or finishes) share the ruled remove
  // name; the description names this row's printing and finish (WCAG 2.4.6).
  const id = useId();
  return (
    <li className="mm-list-row" data-kind={entry.kind}>
      <div className="mm-list-card">
        <Link className="mm-list-name" href={entry.href} prefetch={false}>
          {entry.cardName}
        </Link>
        <span className="mm-list-printing" id={`${id}-printing`}>
          {printingLineOf(entry)}
        </span>
        <span className="mm-list-finish" id={`${id}-finish`}>
          {FINISH_LABELS[entry.requestedFinish]}
        </span>
      </div>
      <span className="mm-list-price">
        <Suspense fallback={formatMoney(entry.askingPriceCents, "usd")}>
          <RowPrice entry={entry} />
        </Suspense>
      </span>
      <span className="mm-list-verdict">
        {priced && (
          <span className={`mm-rec-badge mm-rec-badge--${entry.kind}`}>
            {KIND_LABELS[entry.kind as keyof typeof KIND_LABELS]}
          </span>
        )}
        {priced && entry.deltaBp !== null && (
          <span className="mm-list-delta">{wholePct(entry.deltaBp)}</span>
        )}
      </span>
      <button
        type="button"
        className="mm-list-remove"
        aria-label={fillListCopy(LIST_COPY.remove, { card: entry.cardName })}
        aria-describedby={`${id}-printing ${id}-finish`}
        onClick={() => onRemove(entry)}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      {(entry.appliedFinish !== entry.requestedFinish ||
        (priced && entry.confidence === "low") ||
        stale) && (
        <div className="mm-list-markers">
          {priced && entry.confidence === "low" && (
            <span className="mm-list-marker">{CONFIDENCE_LABELS.low}</span>
          )}
          {entry.appliedFinish !== entry.requestedFinish && (
            <span className="mm-list-marker">{LIST_COPY.fallbackRow}</span>
          )}
          {stale && (
            <span className="mm-list-marker mm-list-stale">
              {LIST_COPY.stale}{" "}
              <Link
                className="mm-list-check-again"
                href={entry.href}
                prefetch={false}
              >
                {LIST_COPY.checkAgain}
              </Link>
            </span>
          )}
        </div>
      )}
    </li>
  );
}

/** The rows; mounted only after hydration, so `now` is read on the client. */
function Rows({
  entries,
  onRemove,
  listRef,
}: {
  entries: readonly ListEntry[];
  onRemove: (entry: ListEntry) => void;
  listRef: React.RefObject<HTMLUListElement | null>;
}) {
  // Read once per mount (S6.1d14): the clock does not tick.
  const [now] = useState(() => Date.now());
  // Named by the page heading, so heading and list navigation place the
  // rows under "Your list", not under the panel's h2 (PR #42 review A11Y-1).
  return (
    <ul
      className="mm-list-rows"
      ref={listRef}
      aria-labelledby={LIST_HEADING_ID}
    >
      {entries.map((entry) => (
        <Row
          key={`${entry.printingId}|${entry.requestedFinish}|${entry.askingPriceCents}`}
          entry={entry}
          now={now}
          onRemove={onRemove}
        />
      ))}
    </ul>
  );
}

interface Line {
  readonly text: string;
  /** The removed entry and its index while Undo is offered. */
  readonly undo: { entry: ListEntry; index: number } | null;
}

type FocusRequest =
  | { readonly kind: "index"; readonly index: number }
  | { readonly kind: "tuple"; readonly tuple: ListTuple };

export interface ListViewProps {
  /** The store; the app's one store unless a test passes its own. */
  readonly store?: ListStore;
}

export function ListView({ store = listStore }: ListViewProps) {
  const snapshot = useListSnapshot(store);
  const [line, setLine] = useState<Line | null>(null);
  // The first client snapshot's dropped count, announced once per mount.
  const [firstDropped, setFirstDropped] = useState<number | null>(null);
  if (snapshot.hydrated && firstDropped === null) {
    setFirstDropped(snapshot.dropped);
  }
  const listRef = useRef<HTMLUListElement | null>(null);
  const pendingFocus = useRef<FocusRequest | null>(null);
  const { entries } = snapshot;
  // A new snapshot replaces `entries` on every change (S6.1d1, S6.2d11).
  const summary = useMemo(() => aggregate(entries), [entries]);
  const showSummary =
    snapshot.hydrated &&
    summary !== null &&
    summary.priced >= SUMMARY_MIN_PRICED;

  // A read never writes (store.ts), so once the dropped entries have been
  // counted for the message, purge them: the message says they "were
  // removed", and a revisit must not announce them again (PR #41 review
  // LP-2). Never for an unknown version (compact writes nothing then).
  useEffect(() => {
    if (
      snapshot.hydrated &&
      snapshot.mode === "storage" &&
      snapshot.dropped > 0
    )
      store.compact();
  }, [snapshot, store]);

  useLayoutEffect(() => {
    const request = pendingFocus.current;
    if (request === null) return;
    pendingFocus.current = null;
    const buttons = [
      ...(listRef.current?.querySelectorAll<HTMLButtonElement>(
        ".mm-list-remove",
      ) ?? []),
    ];
    let target: HTMLElement | null | undefined;
    if (request.kind === "tuple") {
      target = buttons[entries.findIndex((e) => sameTuple(e, request.tuple))];
    } else {
      target = buttons[request.index] ?? buttons[request.index - 1];
    }
    (target ?? document.getElementById(LIST_HEADING_ID))?.focus();
  });

  function remove(entry: ListEntry) {
    // Clear the region first, so a second "Removed {card}." for a card of
    // the same name is a change and is announced (PR #41 review A11Y-1).
    // The dropped message is replaced for good once any line has shown, so
    // an Undo never brings it back (PR #41 review LP-1, A11Y-2).
    flushSync(() => {
      setLine(null);
      setFirstDropped(0);
    });
    const at = store.remove(tupleOf(entry));
    if (at < 0) return;
    pendingFocus.current = { kind: "index", index: at };
    setLine({
      text: fillListCopy(LIST_COPY.removed, { card: entry.cardName }),
      undo: { entry, index: at },
    });
  }

  function undo() {
    if (line?.undo == null) return;
    const { entry, index } = line.undo;
    const result = store.restore(entry, index);
    if (result === "full") {
      // The focused Undo button unmounts; focus the remove button at the old
      // index, else the one before it, else the heading (PR #41 review A11Y-4).
      pendingFocus.current = { kind: "index", index };
      setLine({ text: LIST_COPY.full, undo: null });
      return;
    }
    pendingFocus.current = { kind: "tuple", tuple: tupleOf(entry) };
    setLine(null);
  }

  const status =
    line !== null
      ? line.text
      : firstDropped !== null && firstDropped > 0
        ? fillListCopy(LIST_COPY.dropped, { n: firstDropped })
        : "";

  return (
    <div className="mm-list">
      {snapshot.mode === "memory" && (
        <p className="mm-list-banner" role="note">
          {LIST_COPY.sessionOnly}
        </p>
      )}
      <div className="mm-list-status-line">
        <p className="mm-list-status" role="status">
          {status}
        </p>
        {line?.undo != null && (
          <button type="button" className="mm-list-undo" onClick={undo}>
            {LIST_COPY.undo}
          </button>
        )}
      </div>
      {showSummary && (
        <>
          <ListSummary summary={summary} />
          <p className="mm-list-disclaimer">{RECOMMENDATION_DISCLAIMER}</p>
        </>
      )}
      {snapshot.hydrated && entries.length > 0 && (
        <Rows entries={entries} onRemove={remove} listRef={listRef} />
      )}
      {snapshot.hydrated && entries.length === 0 && (
        <p className="mm-list-empty">
          {LIST_COPY.empty}{" "}
          <Link className="mm-list-empty-cta" href="/evaluate">
            {LIST_COPY.emptyCta}
          </Link>
        </p>
      )}
      {snapshot.hydrated && !showSummary && (
        <p className="mm-list-disclaimer">{RECOMMENDATION_DISCLAIMER}</p>
      )}
    </div>
  );
}
