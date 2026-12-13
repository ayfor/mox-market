import "server-only";

// F5 W1 and W2's server half (S5.1d8): validate the request with S2.1's
// guards, recompute with buildEvaluation (a client kind, price or category
// is never read), map the ok evaluation to a row and write it bounded and
// fail-soft. Every non-write answers { rowId: null }; nothing throws to the
// client. Reads no cookie, header, IP or user agent (S5.1d11).
import {
  buildEvaluation,
  defaultEvaluationDeps,
  type EvaluationDeps,
} from "@/lib/evaluation/build-evaluation";
import { parseCardParam } from "@/lib/evaluation/result-params";
import {
  MAX_ASKING_PRICE_CENTS,
  MIN_ASKING_PRICE_CENTS,
} from "@/lib/recommendation/limits";
import { isScryfallId } from "@/lib/scryfall-id";
import { consoleSink, type RecommendationLogSink } from "./log";
import { logRowOf, type LogRowOptions } from "./row";
import type { LogRequest, LogResult } from "./types";
import { writeLogRow, type WriteOptions } from "./write";

/** Everything logRecommendationWith reaches outside itself. */
export interface LogDeps {
  readonly evaluate: typeof buildEvaluation;
  readonly evaluation: EvaluationDeps;
  readonly write: WriteOptions;
  readonly row?: LogRowOptions;
  readonly log: RecommendationLogSink;
}

export const defaultLogDeps: LogDeps = Object.freeze({
  evaluate: buildEvaluation,
  evaluation: defaultEvaluationDeps,
  write: Object.freeze({}),
  log: consoleSink,
});

const NO_ROW: LogResult = Object.freeze({ rowId: null });

/**
 * The request when every field passes the result route's own guards, else
 * null: the card as parseCardParam accepts it, integer cents in
 * MIN..MAX_ASKING_PRICE_CENTS, normal or foil, a boolean finishFromUrl, and
 * null or one lower-case Scryfall id.
 */
export function parseLogRequest(request: unknown): LogRequest | null {
  if (request === null || typeof request !== "object") return null;
  const { card, askingPriceCents, finish, finishFromUrl, printing } =
    request as Record<string, unknown>;
  if (typeof card !== "string") return null;
  const parsedCard = parseCardParam(card);
  if (parsedCard === null) return null;
  if (
    typeof askingPriceCents !== "number" ||
    !Number.isSafeInteger(askingPriceCents) ||
    askingPriceCents < MIN_ASKING_PRICE_CENTS ||
    askingPriceCents > MAX_ASKING_PRICE_CENTS
  ) {
    return null;
  }
  if (finish !== "normal" && finish !== "foil") return null;
  if (typeof finishFromUrl !== "boolean") return null;
  if (printing !== null && !isScryfallId(printing)) return null;
  return {
    card: parsedCard,
    askingPriceCents,
    finish,
    finishFromUrl,
    printing,
  };
}

/** Logs one recommendation for `request`; { rowId } only when a row was written in time. */
export async function logRecommendationWith(
  request: unknown,
  deps: LogDeps = defaultLogDeps,
): Promise<LogResult> {
  try {
    const query = parseLogRequest(request);
    if (query === null) return NO_ROW;
    const evaluation = await deps.evaluate(query, deps.evaluation);
    if (evaluation.status !== "ok") return NO_ROW;
    const row = logRowOf(evaluation, query, deps.row);
    const outcome = await writeLogRow(row, { log: deps.log, ...deps.write });
    return outcome.status === "ok" ? { rowId: outcome.rowId } : NO_ROW;
  } catch (error) {
    deps.log("evaluation_failed", error);
    return NO_ROW;
  }
}
