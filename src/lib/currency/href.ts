// The currency switch on a result page (S2.9d11): a query-only href to the
// same card, printing and finish, with `cur` set to the new currency and the
// typed amount converted once with the stored rate, half up. With no rate,
// or a price that does not parse, the number is kept as typed. Pure and
// client-safe.
import { parsePriceCents } from "@/lib/evaluation/result-params";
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
 * The price a switch to `to` writes: the typed price restored when this is
 * the way back from `origin`; else converted once when the currencies differ
 * and a rate is given; else as typed.
 */
export function switchedPrice(
  search: CurrencySearchParams,
  to: Currency,
  rateE4: number | null,
  origin: SwitchOrigin | null = null,
): string {
  const { price: typed, cur: from } = typedPriceOf(search);
  if (
    origin !== null &&
    origin.to.cur === from &&
    origin.to.price === typed &&
    origin.from.cur === to
  ) {
    return origin.from.price;
  }
  if (from !== to && rateE4 !== null) {
    const cents = parsePriceCents(typed);
    if (cents !== null) {
      return centsToAmount(convertAmount(cents, from, to, rateE4));
    }
  }
  return typed;
}

/**
 * `?price=…&cur=…[&finish=…][&printing=…]`: the URL's typed price in `to`
 * (switchedPrice). Other parameters are dropped, as a selector switch drops
 * them.
 */
export function currencyHref(
  search: CurrencySearchParams,
  to: Currency,
  rateE4: number | null,
  origin: SwitchOrigin | null = null,
): string {
  const price = switchedPrice(search, to, rateE4, origin);
  let href = `?price=${encodeURIComponent(price)}&${CURRENCY_PARAM}=${to}`;
  for (const key of ["finish", "printing"]) {
    const value = search.get(key);
    if (value !== null) href += `&${key}=${encodeURIComponent(value)}`;
  }
  return href;
}
