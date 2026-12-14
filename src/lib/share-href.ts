// The Share button's link (S7.1d2, S7.1d3; F7 §Functionality; C4.08,
// C4.18): the canonical result URL of the evaluation the page rendered,
// built through resultHref, the one URL builder (S7.1d1). Never
// location.href. Relative: the client prefixes its own origin.
import { centsToAmount } from "@/lib/currency/amount";
import {
  usdCurrency,
  type Evaluation,
} from "@/lib/evaluation/build-evaluation";
import { parseCardParam } from "@/lib/evaluation/result-params";
import { resultHref } from "@/lib/result-href";

type OkEvaluation = Extract<Evaluation, { status: "ok" }>;

/**
 * `/{resolved name}?price={typed amount}&cur={typed cur}&finish={evaluated
 * finish}&printing={resolved id}` for an ok evaluation (insufficient data
 * included). The price and `cur` are the typed amount and its currency,
 * never converted (S2.9d3); `cur` is always written. The finish is the
 * evaluated one (ruling 2026-11-03) and the printing is always the resolved
 * id, so a later change of default printing changes nothing for the
 * recipient. The path is the Scryfall-resolved name, so a fuzzy search
 * shares a clean link; the typed name (`typedCard`, the query's card) only
 * if the resolved one fails the route's guard.
 */
export function shareHref(
  evaluation: OkEvaluation,
  typedCard?: string,
): string {
  const currency =
    evaluation.currency ?? usdCurrency(evaluation.askingPriceCents);
  const path =
    parseCardParam(evaluation.printing.name) ??
    typedCard ??
    evaluation.printing.name;
  return resultHref(
    path,
    centsToAmount(currency.askingAmountCents),
    evaluation.selection.printingId,
    currency.price,
    evaluation.requestedFinish,
  );
}
