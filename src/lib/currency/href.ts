// The currency switch on a result page (S2.9d11): a query-only href to the
// same card, printing and finish, with `cur` set to the new currency and the
// typed amount converted once with the stored rate, half up. With no rate,
// or a price that does not parse, the number is kept as typed. A converted
// amount outside the asking-price range (US$100,000 is CA$143,710 at 1.4371,
// over the $100,000 field cap) is not written: the typed USD price stays and
// `cur` is left out, so the page shows that USD price in the preference the
// switch has just stored (AC-5's path; Codex review of PR #38). Pure and
// client-safe.
import { parsePriceCents } from "@/lib/evaluation/result-params";
import {
  MAX_ASKING_PRICE_CENTS,
  MIN_ASKING_PRICE_CENTS,
} from "@/lib/recommendation/limits";
import { centsToAmount } from "./amount";
import { CURRENCY_PARAM, isCurrency, type Currency } from "./consts";
import { cadToUsdCents, usdToCadCents } from "./convert";

/** Read access to the URL's query. */
export type CurrencySearchParams = Pick<URLSearchParams, "get">;

/** The URL's price currency: its `cur`, lower-cased, else USD (S2.9d9). */
export function priceCurrencyOf(search: CurrencySearchParams): Currency {
  const value = search.get(CURRENCY_PARAM)?.toLowerCase();
  return isCurrency(value) ? value : "usd";
}

/** `amountCents` of `from` in `to`, half up; the same cents when they match. */
export function convertAmount(
  amountCents: number,
  from: Currency,
  to: Currency,
  rateE4: number,
): number {
  if (from === to) return amountCents;
  return from === "usd"
    ? usdToCadCents(amountCents, rateE4)
    : cadToUsdCents(amountCents, rateE4);
}

/** A price as the URL holds it: the typed text and its currency. */
export interface TypedPrice {
  readonly price: string;
  readonly cur: Currency;
}

/**
 * The last switch on this page (critique L1): the URL's price before it and
 * the price it navigated to. Switching back while the URL still holds the
 * converted price restores the typed one, so CA$100.00 → US$69.58 → CA$100.00
 * rather than CA$99.99, and no rate is involved in the way back.
 */
export interface SwitchOrigin {
  readonly from: TypedPrice;
  readonly to: TypedPrice;
}

/** The URL's typed price and its currency. */
export function typedPriceOf(search: CurrencySearchParams): TypedPrice {
  return { price: search.get("price") ?? "", cur: priceCurrencyOf(search) };
}

/**
 * What a switch to `to` writes: the price, and the `cur` to write, or null to
 * leave `cur` out of the URL (a USD price whose display follows the stored
 * preference).
 */
export interface SwitchTarget {
  readonly price: string;
  readonly cur: Currency | null;
}

/**
 * The URL a switch to `to` writes: the typed price restored when this is the
 * way back from `origin`; else converted once when the currencies differ and
 * a rate is given; else as typed. A conversion out of the asking-price range
 * keeps the typed price, and for a USD price leaves `cur` out.
 */
export function switchTarget(
  search: CurrencySearchParams,
  to: Currency,
  rateE4: number | null,
  origin: SwitchOrigin | null = null,
): SwitchTarget {
  const { price: typed, cur: from } = typedPriceOf(search);
  if (
    origin !== null &&
    origin.to.cur === from &&
    origin.to.price === typed &&
    origin.from.cur === to
  ) {
    return { price: origin.from.price, cur: to };
  }
  if (from !== to && rateE4 !== null) {
    const cents = parsePriceCents(typed);
    if (cents !== null) {
      const converted = convertAmount(cents, from, to, rateE4);
      if (
        converted >= MIN_ASKING_PRICE_CENTS &&
        converted <= MAX_ASKING_PRICE_CENTS
      ) {
        return { price: centsToAmount(converted), cur: to };
      }
      return { price: typed, cur: from === "usd" ? null : from };
    }
  }
  return { price: typed, cur: to };
}

/** The price a switch to `to` writes (switchTarget's price). */
export function switchedPrice(
  search: CurrencySearchParams,
  to: Currency,
  rateE4: number | null,
  origin: SwitchOrigin | null = null,
): string {
  return switchTarget(search, to, rateE4, origin).price;
}

/**
 * `?price=…[&cur=…][&finish=…][&printing=…]`: switchTarget's price and
 * currency. Other parameters are dropped, as a selector switch drops them.
 */
export function currencyHref(
  search: CurrencySearchParams,
  to: Currency,
  rateE4: number | null,
  origin: SwitchOrigin | null = null,
): string {
  const target = switchTarget(search, to, rateE4, origin);
  let href = `?price=${encodeURIComponent(target.price)}`;
  if (target.cur !== null) href += `&${CURRENCY_PARAM}=${target.cur}`;
  for (const key of ["finish", "printing"]) {
    const value = search.get(key);
    if (value !== null) href += `&${key}=${encodeURIComponent(value)}`;
  }
  return href;
}
