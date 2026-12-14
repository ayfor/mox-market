// The one builder of result-route links (S2.4d2; AC-1, AC-11; C1.06 = A).
// Both entry forms, the miss-state form and the retired demo route use it, so
// identical input always yields the identical URL. Client-safe: it imports
// the pure price normaliser only.
import type { Currency } from "@/lib/currency/consts";
import { normalisePrice } from "@/lib/evaluation/result-params";
import type { ShownFinish } from "@/lib/recommendation/ui-copy";

/**
 * `/{card}?price={price}`: the card trimmed and encoded as one path segment,
 * the price normalised (`$`, whitespace and thousands commas stripped). No
 * `finish`, so the route defaults to normal, or to the finish a chosen
 * printing offers when it has no normal. A non-empty `printing` (the Set
 * picker's Scryfall id, UI patch 2026-10-30) adds `&printing={id}`, which
 * the result route already reads (S2.3d2). A `currency` adds `&cur=usd` or
 * `&cur=cad`, the price's currency (S2.9d9): the entry forms always pass
 * it, so a shared link evaluates the same for every viewer; without it the
 * link is the pre-S2.9 USD link. It validates nothing: callers run
 * checkEntry first, so it never sees an empty or dot-segment card.
 *
 * A `finish` (S7.1d1) adds `&finish={finish}` after `cur` and before
 * `printing`, the order selectionHref uses; the Share button passes the
 * evaluated finish so the recipient evaluates what the sharer saw. Without
 * it the output is byte-identical to the pre-S7.1 builder.
 */
export function resultHref(
  card: string,
  price: string,
  printing?: string,
  currency?: Currency,
  finish?: ShownFinish,
): string {
  let href = `/${encodeURIComponent(card.trim())}?price=${encodeURIComponent(normalisePrice(price))}`;
  if (currency !== undefined) href += `&cur=${currency}`;
  if (finish !== undefined) href += `&finish=${finish}`;
  return printing ? `${href}&printing=${encodeURIComponent(printing)}` : href;
}

/**
 * The canonical demo link (C1.13 = C): Esper Sentinel at $74.99. A literal,
 * so the redirect reads no input; a test pins it equal to
 * resultHref("Esper Sentinel", "74.99").
 */
export const DEMO_RESULT_HREF = "/Esper%20Sentinel?price=74.99";
