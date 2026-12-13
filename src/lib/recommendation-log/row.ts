import "server-only";

// F5 §Fields from one ok evaluation (S5.1d6; S3.1d2, S3.2d15, S4.1d12).
// Pure: no clock, no I/O. The served kind and confidence, Tier 1's rawKind,
// the dark Tier 2's adjustedKind (null once Tier 2 is served, and null when
// there is no Tier 2), F4's category (never null: a card with none of F4's
// fields carries DEFAULT_CARD_CATEGORY explicitly), and PARAMS_VERSION.
import type { Evaluation } from "@/lib/evaluation/build-evaluation";
import {
  PARAMS_VERSION,
  RECOMMENDATION_PARAMS,
} from "@/lib/recommendation/params";
import { DEFAULT_CARD_CATEGORY } from "@/lib/recommendation/types";
import type { LogRequest, LogRow } from "./types";

type OkEvaluation = Extract<Evaluation, { status: "ok" }>;

export interface LogRowOptions {
  /** Which tier is served; the shipped param unless a test says otherwise. */
  readonly tier2Enabled?: boolean;
}

/**
 * The row for `evaluation`, asked for by the validated `request` (its
 * asking price; the evaluation carries none). Market price and applied
 * finish are null together when no price was applied (S5.1 Deviation 7).
 */
export function logRowOf(
  evaluation: OkEvaluation,
  request: Pick<LogRequest, "askingPriceCents">,
  { tier2Enabled = RECOMMENDATION_PARAMS.TIER2_ENABLED }: LogRowOptions = {},
): LogRow {
  const { tier1, tier2 } = evaluation.tiers;
  const served = tier2Enabled && tier2 !== null ? tier2 : tier1;
  const marketPriceCents = tier1.signals.marketPriceCents;
  const category = served.signals.category ?? DEFAULT_CARD_CATEGORY;
  return {
    cardId: evaluation.printing.id,
    setCode: evaluation.printing.set,
    finish: evaluation.requestedFinish,
    appliedFinish: marketPriceCents === null ? null : evaluation.appliedFinish,
    askingPriceCents: request.askingPriceCents,
    marketPriceCents,
    kind: served.kind,
    confidence: served.confidence,
    rawKind: tier1.kind,
    adjustedKind: tier2Enabled ? null : (tier2?.kind ?? null),
    paramsVersion: PARAMS_VERSION,
    category: { ...category },
  };
}
