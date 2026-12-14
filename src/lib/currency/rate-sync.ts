// The daily reference-rate step (S2.9d6, S2.9d7), run by the existing cron
// handler after its guard, concurrently with the MTGJson sync. It fetches the
// Bank of Canada Valet FXUSDCAD observations with its own budget, keeps each
// observation whose date is a real calendar date and whose rate is a
// four-decimal string within 0.5 to 3.0, and upserts the kept rows in one
// constant, parameterized statement. Nothing is ever deleted, so a failed day
// keeps the last good rate. Never throws: every outcome is a status, and the
// handler reports it without letting it set the HTTP status. The only writer
// of reference_rates (tests/contract/log-write-entry-points.test.ts).
import type { Db } from "@/lib/mtgjson/store";
import { errorText, sanitizeErrorMessage } from "@/lib/mtgjson/store";
import { isCalendarDate } from "@/lib/price-history";
import {
  RATE_FETCH_TIMEOUT_MS,
  RATE_MAX_E4,
  RATE_MIN_E4,
  RATE_SERIES,
  RATE_SOURCE,
  RATE_URL,
} from "./consts";

/** S0.3's rule: constant SQL, every value bound; change-only. */
export const UPSERT_RATES_SQL = `INSERT INTO "reference_rates" ("series", "date", "rate_e4", "source")
SELECT $1::text, d, r, $2::text FROM unnest($3::date[], $4::int4[]) AS t(d, r)
ON CONFLICT ("series", "date") DO UPDATE
  SET "rate_e4" = EXCLUDED."rate_e4", "source" = EXCLUDED."source", "fetched_at" = now()
  WHERE "reference_rates"."rate_e4" IS DISTINCT FROM EXCLUDED."rate_e4"`;

/** The Bank's value: one or two integer digits and one to four decimals. */
const RATE_TEXT = /^(\d{1,2})\.(\d{1,4})$/;

export type RateSyncStatus = "ok" | "provider_failed" | "invalid" | "db_failed";

export interface RateSyncResult {
  readonly status: RateSyncStatus;
  /** The newest kept observation's date, or null. */
  readonly latestDate: string | null;
  readonly latestRateE4: number | null;
  /** Rows inserted or changed. */
  readonly written: number;
}

export interface RateSyncLog {
  info(line: string): void;
  warn(line: string): void;
}

export interface SyncReferenceRateDeps {
  readonly db: Db;
  readonly fetch?: typeof fetch;
  readonly log?: RateSyncLog;
  readonly timeoutMs?: number;
  /** Redacts a secret from error text (the handler's). */
  readonly redact?: (text: string) => string;
}

/** An observation kept for storage. */
export interface RateObservation {
  readonly date: string;
  readonly rateE4: number;
}

/**
 * "1.4371" as 14371, from the string's digits only (never parseFloat); null
 * when the text is not the Bank's shape.
 */
export function parseRateE4(text: unknown): number | null {
  if (typeof text !== "string") return null;
  const match = RATE_TEXT.exec(text);
  if (match === null) return null;
  const [, whole, fraction] = match;
  return (
    Number.parseInt(whole, 10) * 10_000 +
    Number.parseInt(fraction.padEnd(4, "0"), 10)
  );
}

/** What parseObservations found. */
export interface ParsedObservations {
  readonly kept: readonly RateObservation[];
  /** Observations with a valid shape whose rate lies outside the bounds. */
  readonly outOfBounds: readonly string[];
  /** Observations that are not the Bank's shape. */
  readonly malformed: number;
}

/**
 * The body's usable observations, or null when the body is not an object
 * with an `observations` array. Each must have a calendar date `d` and a
 * `FXUSDCAD.v` in the Bank's shape within RATE_MIN_E4 to RATE_MAX_E4; a
 * repeated date keeps its first observation.
 */
export function parseObservations(body: unknown): ParsedObservations | null {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }
  const observations = (body as { observations?: unknown }).observations;
  if (!Array.isArray(observations)) return null;
  const kept: RateObservation[] = [];
  const outOfBounds: string[] = [];
  const seen = new Set<string>();
  let malformed = 0;
  for (const entry of observations) {
    if (entry === null || typeof entry !== "object") {
      malformed++;
      continue;
    }
    const { d, [RATE_SERIES]: series } = entry as Record<string, unknown>;
    const value =
      series !== null && typeof series === "object"
        ? (series as { v?: unknown }).v
        : undefined;
    const rateE4 = parseRateE4(value);
    if (!isCalendarDate(d) || rateE4 === null) {
      malformed++;
      continue;
    }
    if (rateE4 < RATE_MIN_E4 || rateE4 > RATE_MAX_E4) {
      outOfBounds.push(d);
      continue;
    }
    if (seen.has(d)) continue;
    seen.add(d);
    kept.push({ date: d, rateE4 });
  }
  kept.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { kept, outOfBounds, malformed };
}

const result = (
  status: RateSyncStatus,
  kept: readonly RateObservation[] = [],
  written = 0,
): RateSyncResult => {
  const latest = kept.at(-1) ?? null;
  return {
    status,
    latestDate: latest?.date ?? null,
    latestRateE4: latest?.rateE4 ?? null,
    written,
  };
};

/** The one log line a run writes. */
export function rateSummaryLine(
  outcome: RateSyncResult,
  detail?: string,
): string {
  const parts = [
    `[sync-mtgjson] reference_rate ${outcome.status}:`,
    `series=${RATE_SERIES}`,
    `latest_date=${outcome.latestDate ?? "none"}`,
    `latest_rate_e4=${outcome.latestRateE4 ?? "none"}`,
    `written=${outcome.written}`,
  ];
  if (detail !== undefined && detail !== "") parts.push(detail);
  return parts.join(" ");
}

/** Fetch, validate, bound and store the recent FXUSDCAD observations. */
export async function syncReferenceRate({
  db,
  fetch: fetchImpl = globalThis.fetch,
  log = { info: console.info, warn: console.warn },
  timeoutMs = RATE_FETCH_TIMEOUT_MS,
  redact = (text) => text,
}: SyncReferenceRateDeps): Promise<RateSyncResult> {
  const clean = (error: unknown) =>
    sanitizeErrorMessage(redact(errorText(error)));
  const finish = (outcome: RateSyncResult, detail?: string) => {
    const line = rateSummaryLine(outcome, detail);
    if (outcome.status === "ok") log.info(line);
    else log.warn(line);
    return outcome;
  };

  let body: unknown;
  try {
    const response = await fetchImpl(RATE_URL, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: "application/json", "User-Agent": "MoxMarket/1.0" },
    });
    if (!response.ok) {
      return finish(result("provider_failed"), `http=${response.status}`);
    }
    try {
      body = await response.json();
    } catch {
      return finish(result("invalid"), "body=not_json");
    }
  } catch (error) {
    return finish(result("provider_failed"), `error=${clean(error)}`);
  }

  const parsed = parseObservations(body);
  if (parsed === null) return finish(result("invalid"), "body=unexpected");
  const skipped =
    parsed.outOfBounds.length > 0
      ? `out_of_bounds=${parsed.outOfBounds.join(",")}`
      : "";
  if (parsed.kept.length === 0) {
    return finish(
      result("invalid"),
      [skipped, `malformed=${parsed.malformed}`].filter(Boolean).join(" "),
    );
  }

  let written: number;
  try {
    const answer = await db.query(UPSERT_RATES_SQL, [
      RATE_SERIES,
      RATE_SOURCE,
      parsed.kept.map((o) => o.date),
      parsed.kept.map((o) => o.rateE4),
    ]);
    written = answer.rowCount ?? 0;
  } catch (error) {
    return finish(result("db_failed", parsed.kept), `error=${clean(error)}`);
  }
  const detail = [
    skipped,
    parsed.malformed > 0 ? `malformed=${parsed.malformed}` : "",
  ]
    .filter(Boolean)
    .join(" ");
  if (parsed.outOfBounds.length > 0) {
    log.warn(
      `[sync-mtgjson] reference_rate skipped out-of-bounds observations: ${parsed.outOfBounds.join(",")}`,
    );
  }
  return finish(result("ok", parsed.kept, written), detail);
}
