// The stored rate as the page uses it (S2.9d4, S2.9d8, S2.9d10): one read,
// raced to HISTORY_TIMEOUT_MS (HISTORY_COLD_TIMEOUT_MS while the reader is
// cold, as loadMarketSnapshot does), validated, and checked for age. Never
// throws: a missing table, an empty one, a stale, malformed, failed or slow
// read are each `unavailable`, and the page behaves as main in USD. A
// failure logs at warn at most once per reader per RATE_LOG_INTERVAL_MS, so
// a production without 0003 does not log on every page view. The limit is
// in memory, so it is per instance. Server only (through price-history).
import {
  HISTORY_COLD_TIMEOUT_MS,
  HISTORY_TIMEOUT_MS,
} from "@/lib/evaluation/consts";
import { withTimeout } from "@/lib/evaluation/with-timeout";
import { isCalendarDate } from "@/lib/price-history";
import type { UsableRate } from "./consts";
import {
  RATE_LOG_INTERVAL_MS,
  RATE_MAX_AGE_DAYS,
  RATE_MAX_E4,
  RATE_MIN_E4,
  RATE_SERIES,
} from "./consts";

/** One stored row as the reader returns it, unvalidated. */
export interface StoredRate {
  readonly date: unknown;
  readonly rateE4: unknown;
}

/** The read the loader races: the newest row on or before asOf, or null. */
export interface RateReader {
  latest(series: string, asOf: string): Promise<StoredRate | null>;
  /** False until one of this reader's queries has answered (S0.1d15). */
  isWarm?(): boolean;
}

/** Why no rate is usable. */
export type RateUnavailable =
  | "missing"
  | "stale"
  | "failed"
  | "timeout"
  | "malformed";

export type RateResult =
  | ({ readonly status: "ok" } & UsableRate)
  | { readonly status: "unavailable"; readonly why: RateUnavailable };

/** A warn-level line; never a URL, host or message. */
export type RateLog = (line: string) => void;

const defaultLog: RateLog = (line) => console.warn(line);

/** When each reader last logged a failure (per instance). */
const lastLogged = new WeakMap<RateReader, number>();

/** Whole days from `from` to `to`, both 'YYYY-MM-DD'. */
export function daysBetween(from: string, to: string): number {
  const ms =
    Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`);
  return Math.round(ms / 86_400_000);
}

/** A rate_e4 the cron would have stored: an integer within the bounds. */
export function isStorableRate(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= RATE_MIN_E4 &&
    value <= RATE_MAX_E4
  );
}

function budgetOf(reader: RateReader): number {
  let warm: unknown;
  try {
    warm = reader.isWarm?.();
  } catch {
    return HISTORY_TIMEOUT_MS;
  }
  return warm === false ? HISTORY_COLD_TIMEOUT_MS : HISTORY_TIMEOUT_MS;
}

/** A Postgres SQLSTATE or Prisma code, when the error carries a bare one. */
function codeOf(error: unknown): string {
  if (error === null || typeof error !== "object") return typeof error;
  const { code, name } = error as { code?: unknown; name?: unknown };
  const cause = (
    (error as { meta?: { driverAdapterError?: { cause?: unknown } } }).meta
      ?.driverAdapterError?.cause as { originalCode?: unknown } | undefined
  )?.originalCode;
  const safe = (v: unknown) =>
    typeof v === "string" && /^[A-Za-z0-9_]{1,64}$/.test(v) ? v : null;
  return (
    [safe(name), safe(code), safe(cause)].filter((v) => v !== null).join(" ") ||
    "unknown"
  );
}

export interface LoadUsableRateArgs {
  readonly reader: RateReader;
  /** The request's UTC date, 'YYYY-MM-DD'. */
  readonly asOf: string;
  readonly log?: RateLog;
  /** For the log limit; Date.now by default. */
  readonly clock?: () => number;
}

/** The usable rate for asOf, or why there is none. Never throws. */
export async function loadUsableRate({
  reader,
  asOf,
  log = defaultLog,
  clock = Date.now,
}: LoadUsableRateArgs): Promise<RateResult> {
  const unavailable = (why: RateUnavailable, detail?: unknown): RateResult => {
    if (why !== "missing" && why !== "stale") {
      const now = clock();
      const last = lastLogged.get(reader);
      if (last === undefined || now - last >= RATE_LOG_INTERVAL_MS) {
        lastLogged.set(reader, now);
        log(
          `[currency] rate_read_${why}${detail === undefined ? "" : `: ${codeOf(detail)}`}`,
        );
      }
    }
    return { status: "unavailable", why };
  };

  let row: StoredRate | null;
  try {
    row = await withTimeout(
      () => reader.latest(RATE_SERIES, asOf),
      budgetOf(reader),
    );
  } catch (error) {
    const timedOut =
      error instanceof Error && error.name === "HistoryTimeoutError";
    return unavailable(timedOut ? "timeout" : "failed", error);
  }
  if (row === null || row === undefined) return unavailable("missing");
  if (typeof row !== "object") return unavailable("malformed");
  const { date, rateE4 } = row;
  if (!isCalendarDate(date) || !isStorableRate(rateE4) || date > asOf) {
    return unavailable("malformed");
  }
  if (daysBetween(date, asOf) > RATE_MAX_AGE_DAYS) return unavailable("stale");
  return { status: "ok", rateE4, date };
}

/** The usable rate, or null. */
export const usableRateOf = (result: RateResult): UsableRate | null =>
  result.status === "ok" ? { rateE4: result.rateE4, date: result.date } : null;
