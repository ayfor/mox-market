// evaluate_price's result from the page's own evaluation (S12.1; AC-3 to
// AC-5, AC-7). Pure: every string comes from the function or constant the
// result page uses for the same thing (result-view.tsx), so the tool and the
// page cannot drift (brief point b). The reason line, the shock line, the
// fallback notice, the badge and chip words, the source label, the
// disclaimer, the money formatter and the share link are the page's; only
// F12's own lines come from MCP_COPY.
import { CURRENCY_COPY } from "@/lib/copy/currency";
import { RECOMMENDATION_DISCLAIMER, SOURCE_LABEL } from "@/lib/copy/legal";
import { MCP_COPY } from "@/lib/copy/mcp";
import { CONFIDENCE_LABELS, KIND_LABELS } from "@/lib/copy/result-labels";
import type { Currency } from "@/lib/currency/consts";
import { usdFormatter } from "@/lib/currency/format";
import {
  usdCurrency,
  type Evaluation,
} from "@/lib/evaluation/build-evaluation";
import { printingLine } from "@/lib/evaluation/printing-line";
import { shockTooltip } from "@/lib/evaluation/shock-tooltip";
import { FALLBACK_NOTICE, fillTemplate } from "@/lib/recommendation/copy";
import type {
  Confidence,
  Finish,
  RecommendationKind,
} from "@/lib/recommendation/types";
import { FINISH_LABELS, UI_COPY } from "@/lib/recommendation/ui-copy";
import { shareHref } from "@/lib/share-href";
import { MCP_SITE_ORIGIN } from "./consts";

type OkEvaluation = Extract<Evaluation, { status: "ok" }>;
export type NonOkStatus = Exclude<Evaluation["status"], "ok">;

/** evaluate_price's structuredContent for an ok evaluation (plan, Endpoints). */
export interface EvaluatePriceOutput {
  /** Deviation 1: "verdict" in the design; AGENTS.md names it Recommendation. */
  readonly recommendation: RecommendationKind;
  /** Absent for insufficient_data, as the page omits the chip. */
  readonly confidence?: Confidence;
  /** The page's reason line, verbatim. */
  readonly reason: string;
  /** Page order: the shock line, then the fallback notice; [] when none. */
  readonly notices: string[];
  readonly printing: {
    readonly id: string;
    readonly name: string;
    readonly setName: string;
    readonly setCode: string;
    readonly collectorNumber: string;
    /** The applied finish (normal after the C1.21 fallback). */
    readonly finish: Finish;
  };
  /** The typed price's currency. */
  readonly currency: Currency;
  /** The typed amount, in cents of `currency`. */
  readonly askingAmountCents: number;
  /** USD cents, as the engine received them. */
  readonly askingPriceCents: number;
  /** USD cents (signals.marketPriceCents). */
  readonly marketPriceCents: number | null;
  readonly deltaPct: number | null;
  readonly history: {
    readonly snapshotCount: number;
    /** The newest snapshot's UTC date, YYYY-MM-DD; null when none. */
    readonly newestSnapshotDate: string | null;
  };
  readonly source: string;
  readonly disclaimer: string;
  /** MCP_SITE_ORIGIN + the Share button's link (S12.1d7). */
  readonly url: string;
}

/** The page's reason line: the history-down string or the engine's reason. */
export function reasonOf(evaluation: OkEvaluation): string {
  const { kind, reason } = evaluation.recommendation;
  return kind === "insufficient_data" && evaluation.historyUnavailable
    ? UI_COPY.historyUnavailable
    : reason;
}

/** The page's notices in its order: the shock line, then the fallback notice. */
export function noticesOf(evaluation: OkEvaluation): string[] {
  const { signals } = evaluation.recommendation;
  const notices: string[] = [];
  if (signals.shockAnnotation !== null) {
    notices.push(shockTooltip(signals.shockAnnotation));
  }
  if (signals.fallbackNotice) {
    notices.push(
      fillTemplate(FALLBACK_NOTICE, {
        finish: FINISH_LABELS[evaluation.requestedFinish],
      }),
    );
  }
  return notices;
}

/** The result page's URL for the evaluation, on the live site. */
export function resultUrlOf(evaluation: OkEvaluation, card: string): string {
  return MCP_SITE_ORIGIN + shareHref(evaluation, card);
}

/** An ok evaluation as evaluate_price's structured content and text block. */
export function okResult(
  evaluation: OkEvaluation,
  card: string,
): { structuredContent: EvaluatePriceOutput; text: string } {
  const { printing, recommendation, latestSnapshotAt } = evaluation;
  const { kind, confidence, signals } = recommendation;
  const insufficient = kind === "insufficient_data";
  const currency =
    evaluation.currency ?? usdCurrency(evaluation.askingPriceCents);
  const reason = reasonOf(evaluation);
  const notices = noticesOf(evaluation);
  const url = resultUrlOf(evaluation, card);

  const structuredContent: EvaluatePriceOutput = {
    recommendation: kind,
    ...(insufficient ? {} : { confidence }),
    reason,
    notices,
    printing: {
      id: printing.id,
      name: printing.name,
      setName: printing.set_name,
      setCode: printing.set.toUpperCase(),
      collectorNumber: printing.collector_number,
      finish: evaluation.appliedFinish,
    },
    currency: currency.price,
    askingAmountCents: currency.askingAmountCents,
    askingPriceCents: evaluation.askingPriceCents,
    marketPriceCents: signals.marketPriceCents,
    deltaPct: signals.deltaPct,
    history: {
      snapshotCount: signals.snapshotCount30d,
      newestSnapshotDate:
        latestSnapshotAt === null
          ? null
          : latestSnapshotAt.toISOString().slice(0, 10),
    },
    source: SOURCE_LABEL,
    disclaimer: RECOMMENDATION_DISCLAIMER,
    url,
  };

  // S12.1d12: one paragraph block (AC-3). It names the printing and finish
  // priced (review P2), so a client that reads only content, as 2025-03-26
  // clients do, knows what the verdict is about; the full detail is in
  // structuredContent.
  const lines: string[] = [];
  if (kind !== "insufficient_data") {
    lines.push(`${KIND_LABELS[kind]} (${CONFIDENCE_LABELS[confidence]})`);
  }
  lines.push(reason, ...notices);
  if (!insufficient && signals.marketPriceCents !== null) {
    const money = usdFormatter(currency.display, currency.rate);
    lines.push(
      fillTemplate(MCP_COPY.marketLine, {
        price: money(signals.marketPriceCents),
      }),
    );
  }
  const finish = evaluation.appliedFinish;
  lines.push(
    fillTemplate(MCP_COPY.printingLine, {
      name: printing.name,
      printing: printingLine(printing),
      finish: finish === "etched" ? finish : FINISH_LABELS[finish],
    }),
    SOURCE_LABEL,
    RECOMMENDATION_DISCLAIMER,
    url,
  );
  return { structuredContent, text: lines.join("\n") };
}

/** The page's own string for a non-ok status (AC-5; Deviation 3 adds a hint). */
export function statusErrorText(status: NonOkStatus): string {
  switch (status) {
    case "ambiguous":
      return `${UI_COPY.ambiguousCard}\n${MCP_COPY.ambiguousHint}`;
    case "not_found":
      return UI_COPY.cardNotFound;
    case "invalid":
      return UI_COPY.validationError;
    case "currency_unavailable":
      return CURRENCY_COPY.unavailable;
    case "error":
      return UI_COPY.errorPanel;
  }
}
