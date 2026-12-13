import "server-only";

// The request's currency context (S2.9d8, S2.9d13): the visitor's display
// preference from the mm_currency cookie, and the stored rate read at most
// once per request. React's cache() shares the read between the top bar's
// selector and the result panel, keyed by the request's UTC date. It reads
// only: no render writes (C1.28).
import type { UsableRate } from "@/lib/currency/consts";
import {
  CURRENCY_COOKIE,
  isCurrency,
  type Currency,
} from "@/lib/currency/consts";
import {
  loadUsableRate,
  usableRateOf,
  type RateResult,
} from "@/lib/currency/load-rate";
import { prismaRateReader } from "@/lib/currency/rate-reader";
import { utcDate } from "@/lib/evaluation/load-market-snapshot";
import { cookies } from "next/headers";
import { cache } from "react";

/** The usable rate for `asOf`, read once per request. Never throws. */
export const requestRate: (asOf: string) => Promise<RateResult> = cache(
  (asOf: string) => loadUsableRate({ reader: prismaRateReader, asOf }),
);

/** The preference cookie's currency, or null when absent or malformed. */
export function preferenceOf(value: string | undefined): Currency | null {
  const lower = value?.trim().toLowerCase();
  return isCurrency(lower) ? lower : null;
}

/** The visitor's display preference (S2.9d13). */
export async function readPreference(): Promise<Currency | null> {
  const store = await cookies();
  return preferenceOf(store.get(CURRENCY_COOKIE)?.value);
}

/** Today's usable rate, or null (S2.9d4). */
export async function todaysRate(): Promise<UsableRate | null> {
  return usableRateOf(await requestRate(utcDate(new Date())));
}
