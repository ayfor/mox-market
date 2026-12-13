// The recommendation panel by props (S2.1d9; F2 §UI): a pure server
// component, so every state is testable without Scryfall or the reader.
// Every string comes from a copy module (C1.54). An ok panel, the
// insufficient_data one included, carries the printing and finish selectors
// (S2.3, AC-10); their option labels are built here, on the server.
import { CategoryChips } from "@/components/category-chips";
import { DisagreeControl } from "@/components/disagree-control";
import { PriceDock } from "@/components/price-dock";
import {
  LogTriggerHandoff,
  RecommendationLogger,
} from "@/components/recommendation-logger";
import {
  SelectionControls,
  type SelectionOption,
} from "@/components/selection-controls";
import { RECOMMENDATION_DISCLAIMER, SOURCE_LABEL } from "@/lib/copy/legal";
import {
  CONFIDENCE_LABELS,
  KIND_LABELS,
  SHOCK_ICON,
} from "@/lib/copy/result-labels";
import type {
  EvaluatedPrinting,
  Evaluation,
  EvaluationQuery,
} from "@/lib/evaluation/build-evaluation";
import { STALENESS_FLAG_HOURS } from "@/lib/evaluation/consts";
import { printingLine } from "@/lib/evaluation/printing-line";
import { shockTooltip } from "@/lib/evaluation/shock-tooltip";
import { isHistoryStale, relativeTime } from "@/lib/evaluation/staleness";
import { signalTiles } from "@/lib/evaluation/tiles";
import type { LogRequest } from "@/lib/recommendation-log/types";
import { FALLBACK_NOTICE, fillTemplate } from "@/lib/recommendation/copy";
import type { ShockAnnotation } from "@/lib/recommendation/types";
import { FINISH_LABELS, UI_COPY } from "@/lib/recommendation/ui-copy";
import { getCardImageUri } from "@/lib/scryfall";
import { logRecommendation } from "./actions";
import { LookupMiss } from "./lookup-miss";
import { PriceGraph } from "./price-graph";
import { StaleBannerReport } from "./result-slot";
import { RetryButton } from "./retry-button";

/** Scryfall's normal image size, 488 × 680: the card's aspect. */
const CARD_IMAGE_WIDTH = 488;
const CARD_IMAGE_HEIGHT = 680;

type OkEvaluation = Extract<Evaluation, { status: "ok" }>;

export { printingLine };

/** The D2 card header's image, beside the glass panel, never under it (R3, R4). */
function CardArt({ printing }: { printing: EvaluatedPrinting }) {
  const src = getCardImageUri(printing, "normal");
  if (src === null) return null;
  return (
    <div className="mm-card-art">
      {/* R4: the full card, uncropped and unfiltered, as Scryfall serves it. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- R4 needs the original image untouched; next/image would re-encode it */}
      <img
        className="mm-card-image"
        src={src}
        alt={printing.name}
        width={CARD_IMAGE_WIDTH}
        height={CARD_IMAGE_HEIGHT}
      />
    </div>
  );
}

/** Source label, then the history line or the no-history line (AC-7, ADV-7). */
function DataFooter({ evaluation }: { evaluation: OkEvaluation }) {
  const { latestSnapshotAt, now, recommendation, historyUnavailable } =
    evaluation;
  let historyLine: string | null;
  let staleFlag: string | null = null;
  if (historyUnavailable) {
    // The reason line already says the history is unavailable.
    historyLine = null;
  } else if (latestSnapshotAt === null) {
    // "No history" only when nothing was computed from rows either (ADV-7).
    historyLine =
      recommendation.signals.snapshotCount30d === 0 ? UI_COPY.noHistory : null;
  } else {
    historyLine = fillTemplate(UI_COPY.historyLine, {
      N: recommendation.signals.snapshotCount30d,
      relativeTime: relativeTime(latestSnapshotAt, now),
    });
    if (isHistoryStale(latestSnapshotAt, now)) {
      staleFlag = fillTemplate(UI_COPY.staleFlag, {
        hours: STALENESS_FLAG_HOURS,
      });
    }
  }
  return (
    <div className="mm-data-footer">
      <p className="mm-data-source">{SOURCE_LABEL}</p>
      {historyLine !== null && (
        <p className="mm-data-history">
          {historyLine}
          {staleFlag !== null && (
            <>
              {" "}
              <span className="mm-data-stale">{staleFlag}</span>
            </>
          )}
        </p>
      )}
    </div>
  );
}

/**
 * F3's shock annotation beside the confidence chip (S3.2d9): a focusable
 * glyph whose accessible name and tooltip are the filled SHOCK_TOOLTIP. The
 * tooltip is the title attribute plus a CSS bubble on hover and keyboard
 * focus, so no client JavaScript is added. The verdict never changes.
 */
function ShockMark({ annotation }: { annotation: ShockAnnotation }) {
  const text = shockTooltip(annotation);
  return (
    <span
      className="mm-rec-shock"
      role="img"
      aria-label={text}
      title={text}
      tabIndex={0}
      data-tooltip={text}
    >
      <span aria-hidden="true">{SHOCK_ICON}</span>
    </span>
  );
}

/** PrintingSelect's options with their labels, in the selection's order (S2.3d6). */
function selectorOptions(evaluation: OkEvaluation): SelectionOption[] {
  return evaluation.selection.options.map((option) => ({
    id: option.id,
    label: printingLine(option),
    finishes: option.finishes,
  }));
}

/** The printing chip's label below 768 px, "MH2 · #12" (S2.5 AC-8, S2.5d7). */
function printingChip(printing: EvaluatedPrinting): string {
  return fillTemplate(UI_COPY.printingChip, {
    SET: printing.set.toUpperCase(),
    collector_number: printing.collector_number,
  });
}

function OkView({ evaluation }: { evaluation: OkEvaluation }) {
  const { printing, recommendation, requestedFinish, historyUnavailable } =
    evaluation;
  const { kind, confidence, reason, signals } = recommendation;
  const insufficient = kind === "insufficient_data";
  const reasonText =
    insufficient && historyUnavailable ? UI_COPY.historyUnavailable : reason;

  return (
    <div className="mm-result" data-status="ok">
      {evaluation.syncStale && (
        <p className="mm-stale-banner" role="status">
          {UI_COPY.staleBanner}
        </p>
      )}
      {/* The skeleton of the next switch keeps this banner (S2.3 ADV-1). */}
      <StaleBannerReport shown={evaluation.syncStale} />
      <div className="mm-result-grid">
        <CardArt printing={printing} />
        {/* Above both columns from 768 px; after the art on phones (S2.11d2). */}
        <div className="mm-card-heading">
          <h1 className="mm-card-name">{printing.name}</h1>
          <p className="mm-card-set">{printingLine(printing)}</p>
          <CategoryChips category={signals.category} />
        </div>
        <div className="mm-result-main">
          <SelectionControls
            options={selectorOptions(evaluation)}
            printingId={evaluation.selection.printingId}
            printingLabel={printingLine(printing)}
            printingChip={printingChip(printing)}
            finish={requestedFinish}
            offeredFinishes={evaluation.selection.offeredFinishes}
          />
          <section
            className="mm-rec-panel"
            data-kind={kind}
            aria-label={printing.name}
          >
            {!insufficient && (
              <div className="mm-rec-head">
                <span className={`mm-rec-badge mm-rec-badge--${kind}`}>
                  {KIND_LABELS[kind]}
                </span>
                <span className="mm-rec-chip">
                  {CONFIDENCE_LABELS[confidence]}
                </span>
                {signals.shockAnnotation !== null && (
                  <ShockMark annotation={signals.shockAnnotation} />
                )}
              </div>
            )}
            <p className="mm-rec-reason">{reasonText}</p>
            <DisagreeControl />
            <p className="mm-rec-disclaimer">{RECOMMENDATION_DISCLAIMER}</p>
            {signals.fallbackNotice && (
              <p className="mm-rec-notice" role="note">
                {fillTemplate(FALLBACK_NOTICE, {
                  finish: FINISH_LABELS[requestedFinish],
                })}
              </p>
            )}
            {!insufficient && (
              <ul className="mm-rec-tiles">
                {signalTiles(signals).map((tile) => (
                  <li key={tile.id} className="mm-rec-tile" data-tile={tile.id}>
                    <span className="mm-rec-tile-label">{tile.label}</span>
                    <span className="mm-rec-tile-value">{tile.value}</span>
                    {tile.caption !== null && (
                      <span className="mm-rec-tile-caption">
                        {tile.caption}
                      </span>
                    )}
                    {tile.thinData && (
                      <span className="mm-rec-tile-note">
                        {UI_COPY.thinDataNote}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <DataFooter evaluation={evaluation} />
          </section>
          {/* S2.8d4: under the decision panel, as its own glass panel. */}
          <PriceGraph evaluation={evaluation} />
        </div>
      </div>
      {/* Below 768 px only (S2.5 AC-10); outside the panel, whose backdrop
          filter would capture it (S2.5d9). */}
      <PriceDock
        printing={evaluation.selection.printingId}
        finish={requestedFinish}
      />
    </div>
  );
}

/** The panel's query as F5's LogRequest (S5.1d9): no kind, price or category. */
function logRequestOf(query: EvaluationQuery): LogRequest {
  return {
    card: query.card,
    askingPriceCents: query.askingPriceCents,
    finish: query.finish,
    finishFromUrl: query.finishFromUrl ?? true,
    printing: query.printing ?? null,
  };
}

/**
 * One evaluation's panel: the result, the error panel, a lookup miss
 * (S2.4d9), or the validation message. With its query, an ok panel is
 * wrapped in F5's logger (S5.1d9), which writes nothing during the render:
 * the browser posts the Server Action after a submit or a switch. The other
 * panels consume those triggers instead (LogTriggerHandoff, S51-UNHAPPY-1).
 */
export function ResultView({
  evaluation,
  query,
}: {
  evaluation: Evaluation;
  query?: EvaluationQuery;
}) {
  switch (evaluation.status) {
    case "ok":
      return query === undefined ? (
        <OkView evaluation={evaluation} />
      ) : (
        <RecommendationLogger
          request={logRequestOf(query)}
          action={logRecommendation}
        >
          <OkView evaluation={evaluation} />
        </RecommendationLogger>
      );
    case "error":
      return (
        <div
          className="mm-result mm-result-message"
          data-status="error"
          role="alert"
        >
          <p className="mm-result-message-text">{UI_COPY.errorPanel}</p>
          <RetryButton />
          <LogTriggerHandoff retryable />
        </div>
      );
    case "ambiguous":
    case "not_found":
      return (
        <>
          <LookupMiss status={evaluation.status} />
          <LogTriggerHandoff retryable={false} />
        </>
      );
    case "invalid":
      return (
        <div
          className="mm-result mm-result-message"
          data-status="invalid"
          role="alert"
        >
          <p className="mm-result-message-text">{UI_COPY.validationError}</p>
          <LogTriggerHandoff retryable={false} />
        </div>
      );
  }
}
