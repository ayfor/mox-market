import "server-only";

// The Scryfall named lookup, shared and cached (S7.1d11 to S7.1d13; F7
// §Functionality, C4.09). Production was rate-limited by Scryfall on
// 2026-12-12, and every link unfurl fetches the page, so:
//   - React cache() shares one lookup between generateMetadata and the page
//     within a request;
//   - unstable_cache keeps the card for NAMED_LOOKUP_REVALIDATE_SECONDS per
//     normalised name across requests. A hit runs no function, so it never
//     takes a throttle slot or reaches Scryfall. Next 16.1.6 here has
//     cacheComponents off, so "use cache" is not available, and a fetch with
//     next.revalidate would cache below the throttle;
//   - a per-instance in-flight map makes concurrent cold lookups of one name
//     one call.
// A miss (Scryfall's 404, ambiguous or unknown), a failure, a timeout or a
// throttle backlog throws inside the cached function, and unstable_cache
// stores nothing on a throw: a typo is never pinned, and random names add no
// entries. Every miss goes through the existing throttle.
//
// The cached card carries no `prices` (S7.1d12): every field read from it
// (`id`, `name`, `prints_search_uri`) is stable within an hour, and the
// engine's prices come from the uncached prints search. Reads only.
import { NAMED_LOOKUP_REVALIDATE_SECONDS } from "@/lib/evaluation/consts";
import { getCardByName } from "@/lib/scryfall";
import type { ScryfallCard } from "@/types/scryfall";
import { unstable_cache } from "next/cache";
import { cache } from "react";

/** The data cache's key parts; bump the version if the stored shape changes. */
export const NAMED_LOOKUP_KEY_PARTS = ["scryfall-named", "v1"];

/**
 * The cache key for a typed name: trimmed, whitespace collapsed, NFC and
 * lower-cased. Scryfall's fuzzy match ignores case and extra spaces, so
 * every spelling of one name shares one entry.
 */
export function normaliseCardName(name: string): string {
  return name.trim().replace(/\s+/g, " ").normalize("NFC").toLowerCase();
}

/** The named card without `prices`: nothing price-bearing is ever cached. */
function withoutPrices(card: ScryfallCard): ScryfallCard {
  if (card === null || typeof card !== "object") return card;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- dropped on purpose (S7.1d12)
  const { prices, ...rest } = card;
  // The type keeps `prices` required for the prints list; a named card read
  // from here has none, and buildEvaluation never prices it (S7.1d12).
  return rest as ScryfallCard;
}

/** One fuzzy named lookup through the throttle, prices stripped. */
async function fetchNamed(key: string): Promise<ScryfallCard> {
  return withoutPrices(await getCardByName(key, true));
}

const stored = unstable_cache(fetchNamed, NAMED_LOOKUP_KEY_PARTS, {
  revalidate: NAMED_LOOKUP_REVALIDATE_SECONDS,
});

/** Lookups in flight on this instance, by key. */
const inFlight = new Map<string, Promise<ScryfallCard>>();

/** The stored lookup, joined by any concurrent caller of the same key. */
function crossRequest(key: string): Promise<ScryfallCard> {
  const pending = inFlight.get(key);
  if (pending !== undefined) return pending;
  const call = stored(key).finally(() => inFlight.delete(key));
  inFlight.set(key, call);
  return call;
}

/**
 * The named card for `name`, fuzzy: shared within a request, cached across
 * requests. Throws like getCardByName on every miss and failure.
 */
export const namedLookup: (name: string) => Promise<ScryfallCard> = cache(
  (name: string) => crossRequest(normaliseCardName(name)),
);
