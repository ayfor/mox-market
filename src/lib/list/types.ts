// F6's list entry (S6.1d2; F6 §Store, the entry table): exactly sixteen
// fields, a frozen copy of one rendered evaluation, so /list renders it with
// no recompute. No log row id (C4.01). Types only, so client and server
// modules share it.

/** The finishes a user can request (Etched stays hidden, C1.08). */
export type ListRequestedFinish = "normal" | "foil";
/** The finish whose price the engine used; differs on a fallback. */
export type ListAppliedFinish = "normal" | "foil" | "etched";
export type ListCurrency = "usd" | "cad";
export type ListKind = "buy" | "fair" | "wait" | "insufficient_data";
export type ListConfidence = "high" | "medium" | "low";

export interface ListEntry {
  /** Scryfall card id of the resolved printing, lower case. */
  readonly printingId: string;
  readonly cardName: string;
  readonly setCode: string;
  readonly setName: string;
  readonly collectorNumber: string;
  readonly requestedFinish: ListRequestedFinish;
  readonly appliedFinish: ListAppliedFinish;
  /** USD cents, the value the engine evaluated. */
  readonly askingPriceCents: number;
  /** Cents of `typedCurrency`, the amount as typed (S2.9). */
  readonly typedAmountCents: number;
  readonly typedCurrency: ListCurrency;
  readonly kind: ListKind;
  readonly confidence: ListConfidence;
  /** Basis points, never a float; null when not computed. */
  readonly deltaBp: number | null;
  /** USD cents; null when there was no market price. */
  readonly marketPriceCents: number | null;
  /** ISO 8601 UTC, the evaluation's clock. */
  readonly evaluatedAt: string;
  /** The canonical result URL for this check (S7.1's shareHref). */
  readonly href: string;
}

/** The duplicate key (S6.1d4): two printings of one set never collide. */
export interface ListTuple {
  readonly printingId: string;
  readonly requestedFinish: ListRequestedFinish;
  readonly askingPriceCents: number;
}

/** The tuple of an entry. */
export function tupleOf(entry: ListTuple): ListTuple {
  return {
    printingId: entry.printingId,
    requestedFinish: entry.requestedFinish,
    askingPriceCents: entry.askingPriceCents,
  };
}

/** True when two entries share a tuple. */
export function sameTuple(a: ListTuple, b: ListTuple): boolean {
  return (
    a.printingId === b.printingId &&
    a.requestedFinish === b.requestedFinish &&
    a.askingPriceCents === b.askingPriceCents
  );
}
