// Input and URL-param validation for the result route (S2.1d5, C1.52; F2
// Fields). One pure module for the client entry form and the server page, so
// both accept exactly the same prices. Client-safe: imports constants only.
import {
  CURRENCY_PARAM,
  isCurrency,
  type Currency,
} from "@/lib/currency/consts";
import {
  MAX_ASKING_PRICE_CENTS,
  MIN_ASKING_PRICE_CENTS,
} from "@/lib/recommendation/limits";
import type { ShownFinish } from "@/lib/recommendation/ui-copy";
import { SCRYFALL_ID } from "@/lib/scryfall-id";
import { CARD_PARAM_MAX_CHARS } from "./consts";

/** `$` and every whitespace character, stripped before parsing. */
const PRICE_NOISE = /[$\s]/g;

/**
 * Commas only as thousands separators: "1,234.50" and "100,000" pass,
 * "74,99", "0,50" and "1,5" (decimal commas) do not (ADV-3, S2.1d24).
 */
const THOUSANDS_GROUPED = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/;

/** F2 Fields: up to six whole-dollar digits and up to two decimals. */
const PRICE_SHAPE = /^\d{1,6}(\.\d{1,2})?$/;

/** Unicode category Cc: C0, DEL and C1 control characters. */
const CONTROL_CHARACTER = /\p{Cc}/u;

/**
 * Unicode category Cs: a lone surrogate, which makes the string ill-formed
 * UTF-16 and makes encodeURIComponent throw (S2.4 ADV-2). A valid pair is
 * one astral code point under the u flag, so it never matches.
 */
const LONE_SURROGATE = /\p{Cs}/u;

/**
 * The asking price with `$` and whitespace removed, and commas removed only
 * when they group thousands (F2 Fields, narrowed by ADV-3: a decimal comma
 * such as "74,99" is left in place, so the price is invalid rather than read
 * as $7,499).
 */
export function normalisePrice(raw: string): string {
  const price = raw.replace(PRICE_NOISE, "");
  return THOUSANDS_GROUPED.test(price) ? price.replace(/,/g, "") : price;
}

/**
 * The asking price in integer cents, or null when it is not a valid price:
 * the normalised text must match F2's shape, and the cents must lie within
 * MIN_ASKING_PRICE_CENTS..MAX_ASKING_PRICE_CENTS ($0.01 to $100,000).
 */
export function parsePriceCents(raw: string): number | null {
  const price = normalisePrice(raw);
  if (!PRICE_SHAPE.test(price)) return null;
  const cents = Math.round(Number(price) * 100);
  return cents >= MIN_ASKING_PRICE_CENTS && cents <= MAX_ASKING_PRICE_CENTS
    ? cents
    : null;
}

/** "." and "..": path dot segments, which a URL resolves away (ADV-6). */
const DOT_SEGMENTS: readonly string[] = [".", ".."];

/**
 * The card name when it passes F2's pre-Scryfall guard, else null: trimmed,
 * 1 to CARD_PARAM_MAX_CHARS code points, well-formed (no lone surrogate, S2.4
 * ADV-2), no control character, and not a dot segment ("." or ".."), which
 * cannot round-trip through the path. The entry forms run the same guard
 * before they navigate (ADV-6).
 */
export function parseCardParam(raw: string): string | null {
  const card = raw.trim();
  const length = [...card].length;
  if (length < 1 || length > CARD_PARAM_MAX_CHARS) return null;
  if (DOT_SEGMENTS.includes(card)) return null;
  if (LONE_SURROGATE.test(card)) return null;
  return CONTROL_CHARACTER.test(card) ? null : card;
}

/** The result page's search params, as Next hands them over. */
export type ResultSearchParams = Readonly<
  Record<string, string | string[] | undefined>
>;

/** What the result page renders for a request. */
export type ResultParams =
  /** The card fails the guard: notFound() before any Scryfall call. */
  | { readonly kind: "not_found" }
  /** No usable query: the entry form, prefilled; `error` shows the validation string. */
  | {
      readonly kind: "form";
      readonly card: string;
      readonly price: string;
      readonly error: boolean;
      /** The URL's valid `cur` (S2.9d9), or null when absent or invalid. */
      readonly priceCurrency: Currency | null;
    }
  /** A valid query: compute on the server. */
  | {
      readonly kind: "ok";
      readonly card: string;
      readonly price: string;
      /** The typed amount in integer cents of `priceCurrency` (S2.9d1). */
      readonly askingPriceCents: number;
      /** The currency of `price`: the URL's `cur`, else USD (S2.9d9). */
      readonly priceCurrency: Currency;
      /** False when the URL names no `cur`, so the price is USD by default. */
      readonly curFromUrl: boolean;
      /** The URL's `cur`, else the visitor's preference, else USD (S2.9d9). */
      readonly displayCurrency: Currency;
      readonly finish: ShownFinish;
      /**
       * False when the URL names no finish, so `finish` is the normal
       * default: a chosen printing that does not offer normal is then
       * evaluated in the finish it does offer (ruling 2026-11-03).
       */
      readonly finishFromUrl: boolean;
      /** A Scryfall card id, lower-cased; null is the default printing (S2.3d2). */
      readonly printing: string | null;
      /**
       * The Suspense key: card, cents, the price and display currencies,
       * finish and printing (S2.1d5, S2.3d2, S2.9d9).
       * A printing with no finish in the URL ends in "|auto": it can be
       * evaluated in another finish than the same URL with finish=normal.
       */
      readonly paramsKey: string;
    };

const SHOWN_FINISHES: readonly string[] = ["normal", "foil"];

/**
 * A Scryfall card id in any case (S2.3d2, C1.52): the shared lower-case
 * pattern (ADV-5), case-insensitive, so a hand-typed upper-case id is
 * lower-cased rather than rejected.
 */
const SCRYFALL_ID_ANY_CASE = new RegExp(SCRYFALL_ID.source, "i");

/**
 * The `printing` param (S2.3d2, AC-9): absent or exactly empty is null (the
 * default printing); a Scryfall id is lower-cased, since Scryfall's ids are;
 * anything else, a repeated `printing` included, is invalid.
 */
function parsePrinting(
  value: string | string[] | undefined,
): { valid: true; printing: string | null } | { valid: false } {
  const { value: raw, repeated } = single(value);
  if (repeated) return { valid: false };
  if (raw === undefined || raw === "") return { valid: true, printing: null };
  return SCRYFALL_ID_ANY_CASE.test(raw)
    ? { valid: true, printing: raw.toLowerCase() }
    : { valid: false };
}

/** A single value, or undefined when the parameter is absent or repeated. */
function single(value: string | string[] | undefined): {
  value: string | undefined;
  repeated: boolean;
} {
  if (Array.isArray(value)) return { value: value[0], repeated: true };
  return { value, repeated: false };
}

/**
 * The card path segment decoded exactly once, or null when its percent
 * encoding is malformed. Next 16.5.3 hands `params.card` over still encoded
 * ("Esper%20Sentinel"; checked on `next start`, S2.1d5 and S0.5 T9).
 */
export function decodeCardSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/**
 * The `cur` param (S2.9d9): absent is null (a USD price); "usd" or "cad" in
 * any case is that currency; anything else, a repeated or empty `cur`
 * included, is invalid. Never silently read as USD (Deviation 3).
 */
function parseCurrency(
  value: string | string[] | undefined,
): { valid: true; currency: Currency | null } | { valid: false } {
  const { value: raw, repeated } = single(value);
  if (repeated) return { valid: false };
  if (raw === undefined) return { valid: true, currency: null };
  const lower = raw.toLowerCase();
  return isCurrency(lower)
    ? { valid: true, currency: lower }
    : { valid: false };
}

/**
 * Validates the card path segment, as Next hands it over (still encoded),
 * and the search params (C1.52). A malformed or invalid card is not_found; a
 * missing price is the form without an error; an invalid or repeated price,
 * or a finish other than normal or foil (etched included, C1.08 = A), is the
 * form with the error. A `printing` that is not one Scryfall id (S2.3d2) is
 * the form with the error too, before any Scryfall call, also when the price
 * is blank.
 */
export function parseResultParams(
  cardSegment: string,
  search: ResultSearchParams,
  /** The visitor's display preference (S2.9d13); null is none. */
  preference: Currency | null = null,
): ResultParams {
  const decoded = decodeCardSegment(cardSegment);
  const card = decoded === null ? null : parseCardParam(decoded);
  if (card === null) return { kind: "not_found" };

  const price = single(search.price);
  const finish = single(search.finish);
  const typedPrice = price.value ?? "";
  const finishValid =
    !finish.repeated &&
    (finish.value === undefined || SHOWN_FINISHES.includes(finish.value));
  const printing = parsePrinting(search.printing);
  const cur = parseCurrency(search[CURRENCY_PARAM]);
  const formCurrency = cur.valid ? cur.currency : null;

  if (!price.repeated && typedPrice.trim() === "") {
    const error = !finishValid || !printing.valid || !cur.valid;
    return {
      kind: "form",
      card,
      price: typedPrice,
      error,
      priceCurrency: formCurrency,
    };
  }
  const cents = price.repeated ? null : parsePriceCents(typedPrice);
  if (cents === null || !finishValid || !printing.valid || !cur.valid) {
    return {
      kind: "form",
      card,
      price: typedPrice,
      error: true,
      priceCurrency: formCurrency,
    };
  }
  const priceCurrency = cur.currency ?? "usd";
  const displayCurrency = cur.currency ?? preference ?? "usd";
  const shownFinish = (finish.value ?? "normal") as ShownFinish;
  const finishFromUrl = finish.value !== undefined;
  const autoFinish = !finishFromUrl && printing.printing !== null;
  return {
    kind: "ok",
    card,
    price: typedPrice,
    askingPriceCents: cents,
    priceCurrency,
    curFromUrl: cur.currency !== null,
    displayCurrency,
    finish: shownFinish,
    finishFromUrl,
    printing: printing.printing,
    paramsKey: `${card}|${cents}|${priceCurrency}|${displayCurrency}|${shownFinish}|${printing.printing ?? ""}${autoFinish ? "|auto" : ""}`,
  };
}
