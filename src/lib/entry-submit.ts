// The entry forms' shared submit path (S2.4d3; AC-2, AC-3, AC-15; C1.52):
// one validator for the landing form, /evaluate and the miss-state form, and
// the one-shot submit marker S5.1 consumes (C1.28 = A: written in the
// browser, never to the server). Client-safe: no server imports, no React.
import type { Currency } from "@/lib/currency/consts";
import {
  parseCardParam,
  parsePriceCents,
} from "@/lib/evaluation/result-params";
import { resultHref } from "./result-href";
import { isScryfallId } from "./scryfall-id";

/** What a submit with these field values does. */
export type EntryCheck =
  /** A field is empty or whitespace: submit stays disabled with the helper. */
  | { readonly status: "empty" }
  /**
   * The card fails the route's guard ("." or "..", a control character, a
   * lone surrogate, too long) or names a built top-level route.
   */
  | { readonly status: "bad_card" }
  /** The price fails S2.1's parser. */
  | { readonly status: "bad_price" }
  /** Valid: navigate to `href`. */
  | { readonly status: "ok"; readonly href: string };

/**
 * The top-level paths a built route answers before the result route can see
 * them (S2.4 ADV-6): a card typed as exactly one of these would land on that
 * route instead ("sample" on the demo redirect, "evaluate" on the empty
 * form, "favicon.ico" on the icon), so the forms reject it as a card they
 * cannot look up. Only the entry forms read this list; the result route
 * keeps C2-B.11 = A's fall-through for every path no route claims ("api",
 * "_next" and "assets" reach /[card] on `next start`). entry-submit.test.ts
 * pins it against src/app and public.
 */
export const RESERVED_TOP_LEVEL_SEGMENTS: readonly string[] = Object.freeze([
  // S13.1: the affiliate disclosures page.
  "disclosures",
  "evaluate",
  "favicon.ico",
  // S6.1 (Deviation 3): the list page.
  "list",
  "sample",
]);

/**
 * True when submit stays disabled: a field is empty or whitespace. Builds no
 * href, so a render can call it with any text (S2.4 ADV-2).
 */
export function isEntryEmpty(card: string, price: string): boolean {
  return card.trim() === "" || price.trim() === "";
}

/**
 * The outcome of submitting `card` and `price`, checked in the order the
 * forms show it: empty, then the card guard, then the price. Never throws:
 * the card guard rejects a lone surrogate before resultHref encodes it
 * (S2.4 ADV-2). An optional `printing` from the Set picker joins the href
 * only when it is one Scryfall id; anything else is dropped, so the result
 * page picks its default printing. A `currency` is the price's (S2.9d9) and
 * joins the href as `cur`.
 */
export function checkEntry(
  card: string,
  price: string,
  printing?: string,
  currency?: Currency,
): EntryCheck {
  if (isEntryEmpty(card, price)) return { status: "empty" };
  const parsed = parseCardParam(card);
  if (parsed === null || RESERVED_TOP_LEVEL_SEGMENTS.includes(parsed)) {
    return { status: "bad_card" };
  }
  if (parsePriceCents(price) === null) return { status: "bad_price" };
  const set = isScryfallId(printing) ? printing : undefined;
  return { status: "ok", href: resultHref(card, price, set, currency) };
}

// The one-shot submit marker lives in ./submit-marker (no imports), so the
// result page's navigation can clear one without pulling the parsers into
// the selectors' client bundle (PR #28 review, S51-UNHAPPY-1).
export {
  clearSubmitMarker,
  consumerMarkerKey,
  markSubmit,
  submitMarkerKey,
  type MarkerEnv,
} from "./submit-marker";
