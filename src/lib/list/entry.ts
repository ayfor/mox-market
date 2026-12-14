// The list entry of a rendered evaluation (S6.1d2; F6 §Store; C4.01,
// C4.07). Built on the server during the result panel's render and passed
// to the Add button as a prop, so it is in the first HTML. Exactly F6's
// sixteen fields: the evaluation holds no log row id (it exists before any
// log) and this reads none, so none can reach the entry. Money is integer
// cents; `href` is S7.1's canonical result URL, so a list row reopens the
// same check. Server side: it reaches the evaluation's types and shareHref.
import {
  usdCurrency,
  type Evaluation,
} from "@/lib/evaluation/build-evaluation";
import { shareHref } from "@/lib/share-href";
import type { ListEntry } from "./types";

type OkEvaluation = Extract<Evaluation, { status: "ok" }>;

/** F6's entry for an ok evaluation (insufficient data included). */
export function listEntryOf(
  evaluation: OkEvaluation,
  typedCard?: string,
): ListEntry {
  const { printing, recommendation } = evaluation;
  const currency =
    evaluation.currency ?? usdCurrency(evaluation.askingPriceCents);
  return {
    printingId: evaluation.selection.printingId,
    cardName: printing.name,
    setCode: printing.set,
    setName: printing.set_name,
    collectorNumber: printing.collector_number,
    requestedFinish: evaluation.requestedFinish,
    appliedFinish: evaluation.appliedFinish,
    askingPriceCents: evaluation.askingPriceCents,
    typedAmountCents: currency.askingAmountCents,
    typedCurrency: currency.price,
    kind: recommendation.kind,
    confidence: recommendation.confidence,
    deltaBp: recommendation.signals.deltaBp,
    marketPriceCents: recommendation.signals.marketPriceCents,
    evaluatedAt: evaluation.now.toISOString(),
    href: shareHref(evaluation, typedCard),
  };
}
