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

/**
 * `?price=…&cur=…[&finish=…][&printing=…]`: the URL's typed price in `to`,
 * converted once when the currencies differ and a rate is given. Other
 * parameters are dropped, as a selector switch drops them.
 */
export function currencyHref(
  search: CurrencySearchParams,
  to: Currency,
  rateE4: number | null,
): string {
  const from = priceCurrencyOf(search);
  const typed = search.get("price") ?? "";
  let price = typed;
  if (from !== to && rateE4 !== null) {
    const cents = parsePriceCents(typed);
    if (cents !== null) {
      price = centsToAmount(convertAmount(cents, from, to, rateE4));
    }
  }
  let href = `?price=${encodeURIComponent(price)}&${CURRENCY_PARAM}=${to}`;
  for (const key of ["finish", "printing"]) {
    const value = search.get(key);
    if (value !== null) href += `&${key}=${encodeURIComponent(value)}`;
  }
  return href;
}
