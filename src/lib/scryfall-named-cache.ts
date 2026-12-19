import "server-only";

// The Scryfall named lookup, shared and cached (S7.1d11 to S7.1d13; F7
// §Functionality, C4.09). Production was rate-limited by Scryfall on
// 2026-12-12, and every link unfurl fetches the page, so:
//   - React cache() shares one lookup between generateMetadata and the page
//     within a request;
//   - unstable_cache keeps the card for NAMED_LOOKUP_REVALIDATE_SECONDS per
//     normalised name across requests. A hit runs no function, so it never
//     takes a throttle slot or reaches Scryfall. Next 16.5.3 here has
//     cacheComponents off, so "use cache" is not available, and a fetch with
//     next.revalidate would cache below the throttle;
//   - a per-instance in-flight map makes concurrent cold lookups of one name
//     one call.
// A miss (Scryfall's 404, ambiguous or unknown), a failure, a timeout or a
// throttle backlog throws inside the cached function, and unstable_cache
// stores nothing on a throw: a typo is never pinned, and random names add no
// entries. Only canonical keys are stored (S7.1d17, critique S71-URLSEC-1): a
// fuzzy hit whose resolved name does not normalise to the typed key, or a
// malformed result, is returned uncached, so a stream of near-miss spellings
// adds no entries either, and the store is bounded by the number of real
// card names. Shared links carry the resolved name, so unfurls still hit the
// cache (AC-7). Every uncached lookup goes through the existing throttle.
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

/**
 * Thrown inside the cached function to return a card without storing it:
 * unstable_cache stores nothing on a throw and rethrows the same error.
 */
class UncachedHit extends Error {
  constructor(readonly card: ScryfallCard) {
    super("named lookup: not a canonical key");
  }
}

/** A non-empty string, read from an untyped payload field. */
function isFilled(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/**
 * True when `card` is a card whose own name normalises to `key` and that
 * carries every field read from it downstream (`id`, `name`,
 * `prints_search_uri`). A canonical name with a missing field is returned
 * uncached, so one malformed payload cannot make the card unavailable for
 * the revalidate window (PR #40 Codex review).
 */
function isCanonical(card: ScryfallCard, key: string): boolean {
  if (card === null || typeof card !== "object") return false;
  const name: unknown = card.name;
  return (
    isFilled(name) &&
    normaliseCardName(name) === key &&
    isFilled(card.id as unknown) &&
    isFilled(card.prints_search_uri as unknown)
  );
}

/**
 * One fuzzy named lookup through the throttle, prices stripped. Only a card
 * under its own canonical key is returned for storage; any other result
 * leaves as an UncachedHit.
 */
async function fetchNamed(key: string): Promise<ScryfallCard> {
  const card = withoutPrices(await getCardByName(key, true));
  if (!isCanonical(card, key)) throw new UncachedHit(card);
  return card;
}

const storedOnly = unstable_cache(fetchNamed, NAMED_LOOKUP_KEY_PARTS, {
  revalidate: NAMED_LOOKUP_REVALIDATE_SECONDS,
});

/** The stored lookup, with an uncached hit returned rather than thrown. */
function stored(key: string): Promise<ScryfallCard> {
  return storedOnly(key).catch((error: unknown) => {
    if (error instanceof UncachedHit) return error.card;
    throw error;
  });
}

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
