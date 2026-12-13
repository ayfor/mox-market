// S2.9's currency constants (S2.9d2, S2.9d6 to S2.9d10, S2.9d13). None is a
// RECOMMENDATION_PARAMS value: currency is display and input only (S2.9d1),
// so none moves PARAMS_VERSION. Imports nothing, so client and server
// modules share it.

/** The two currencies S2.9 offers ("USD and CAD only for S2.9", Josh 2026-12-12). */
export const CURRENCIES = Object.freeze(["usd", "cad"] as const);

export type Currency = (typeof CURRENCIES)[number];

/** True for exactly "usd" or "cad". */
export function isCurrency(value: unknown): value is Currency {
  return (
    typeof value === "string" &&
    (CURRENCIES as readonly string[]).includes(value)
  );
}

/** A usable stored rate: CAD per USD times 10,000, and its observation date. */
export interface UsableRate {
  readonly rateE4: number;
  /** 'YYYY-MM-DD'. */
  readonly date: string;
}

/** The Bank of Canada's daily USD/CAD series: CAD per one USD. */
export const RATE_SERIES = "FXUSDCAD";

/** The stored rows' source column. */
export const RATE_SOURCE = "bank-of-canada-valet";

/**
 * The Valet observations URL: the ten most recent business days, so a missed
 * day or an outage of up to two weeks is back-filled by the next good run.
 */
export const RATE_URL = `https://www.bankofcanada.ca/valet/observations/${RATE_SERIES}/json?recent=10`;

/** The rate fetch's own budget inside the cron (S2.9d7). */
export const RATE_FETCH_TIMEOUT_MS = 8_000;

/**
 * The whole rate step's budget inside the cron, fetch and upsert together
 * (Codex review of PR #38). The step starts with the MTGJson sync, so a
 * stalled rate write releases the response long before the sync's 270 s
 * deadline (S0.3d15) and Vercel's 300 s limit.
 */
export const RATE_STEP_TIMEOUT_MS = 30_000;

/** rate_e4 is the rate times this: four decimals, as the Bank publishes it. */
export const RATE_SCALE = 10_000;

/** The lowest rate kept and stored: 0.5 CAD per USD (S2.9d6; the table's CHECK). */
export const RATE_MIN_E4 = 5_000;

/** The highest rate kept and stored: 3.0 CAD per USD (S2.9d6; the table's CHECK). */
export const RATE_MAX_E4 = 30_000;

/**
 * A stored rate older than this many calendar days at the request's UTC date
 * is not used (S2.9d10). The 17:00 UTC cron stores the previous business
 * day's rate, so with every run succeeding the worst case is six days: after
 * Christmas on a Thursday or Friday the 2026-12-29 observation is first
 * stored on 2026-12-30, which until then reads 2026-12-24 (critique
 * S29-SCHEMA-2). Eight leaves two failed or late runs of margin there; a
 * third makes CAD unavailable until the next good run. It still refuses a
 * rate the cron has not refreshed for over a week. Josh ruled eight on
 * 2026-12-13 ("go with 8 days"); seven was the first build's value.
 */
export const RATE_MAX_AGE_DAYS = 8;

/** A failed rate read logs at most once per instance per this interval (S2.9d8). */
export const RATE_LOG_INTERVAL_MS = 600_000;

/** The display-currency preference cookie (S2.9d13); never mm_session. */
export const CURRENCY_COOKIE = "mm_currency";

/** The preference cookie's lifetime, one year in seconds. */
export const CURRENCY_COOKIE_MAX_AGE = 31_536_000;

/** The URL parameter naming the price's currency (S2.9d9). */
export const CURRENCY_PARAM = "cur";
