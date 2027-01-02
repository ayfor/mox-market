// The recommendation panel by props (S2.1d9; F2 §UI): a pure server
// component, so every state is testable without Scryfall or the reader.
// Every string comes from a copy module (C1.54). An ok panel, the
// insufficient_data one included, carries the printing and finish selectors
// (S2.3, AC-10); their option labels are built here, on the server.
//
// S2.9: in CAD every money value converts at the stored rate (tile captions,
// the graph, the dock's starting amount) and the data footer names the rate
// and its date once; percentages never change. A CAD price with no usable
// rate is a message panel (currency_unavailable, Deviation 2).
//
// S7.1: every ok panel (Buy, Fair, Wait, insufficient data) carries the
// actions row with Share, after the Disagree line and before the
// disclaimer; the message panels carry none.
//
// S6.1: "Add to list" joins Share in that row, its F6 entry built here from
// the rendered evaluation (listEntryOf), so it is in the first HTML.
//
// S3.3: when the served result carries F3's shock annotation, its filled
// locked sentence is a visible line directly under the reason, and the ⚠️
// beside the chip is decorative (aria-hidden, no tooltip, no focus stop).
//
// S13.1: when a retailer is configured, every ok panel ends with the retailer
// links block, built here from the printing and the affiliate configuration
// passed in (no block by default). The block never reads the recommendation,
// so it is the same for Buy, Fair, Wait and insufficient data (S13.1d5);
// message panels carry none.
import { AddToListAction } from "@/components/add-to-list-action";
import { CategoryChips } from "@/components/category-chips";
import { DisagreeControl } from "@/components/disagree-control";
import { PriceDock } from "@/components/price-dock";
import {
  LogTriggerHandoff,
  RecommendationLogger,
} from "@/components/recommendation-logger";
import { ResultActions } from "@/components/result-actions";
import { RetailerLinks } from "@/components/retailer-links";
import {
  SelectionControls,
  type SelectionOption,
} from "@/components/selection-controls";
import { ShareAction } from "@/components/share-action";
import { CURRENCY_COPY } from "@/lib/copy/currency";
import { RECOMMENDATION_DISCLAIMER, SOURCE_LABEL } from "@/lib/copy/legal";
import {
  CONFIDENCE_LABELS,
  KIND_LABELS,
  SHOCK_ICON,
} from "@/lib/copy/result-labels";
import { centsToAmount } from "@/lib/currency/amount";
import { usdToCadCents } from "@/lib/currency/convert";
import { rateNote, usdFormatter } from "@/lib/currency/format";
import {
  usdCurrency,
  type EvaluatedPrinting,
  type Evaluation,
  type EvaluationCurrency,
  type EvaluationQuery,
} from "@/lib/evaluation/build-evaluation";
import { STALENESS_FLAG_HOURS } from "@/lib/evaluation/consts";
import { printingLine } from "@/lib/evaluation/printing-line";
import { shockTooltip } from "@/lib/evaluation/shock-tooltip";
import { isHistoryStale, relativeTime } from "@/lib/evaluation/staleness";
import { signalTiles } from "@/lib/evaluation/tiles";
import { listEntryOf } from "@/lib/list/entry";
import type { LogRequest } from "@/lib/recommendation-log/types";
import { FALLBACK_NOTICE, fillTemplate } from "@/lib/recommendation/copy";
import type { ShockAnnotation } from "@/lib/recommendation/types";
import { FINISH_LABELS, UI_COPY } from "@/lib/recommendation/ui-copy";
import { buildRetailerLinks } from "@/lib/retailers/links";
import { NO_AFFILIATES, type RetailerConfig } from "@/lib/retailers/types";
import { getCardImageUri } from "@/lib/scryfall";
import { shareHref } from "@/lib/share-href";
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

/** The panel's currencies; absent reads as USD (S2.9). */
const currencyOf = (evaluation: OkEvaluation): EvaluationCurrency =>
  evaluation.currency ?? usdCurrency(evaluation.askingPriceCents);

/**
 * The rate line under the source label (S2.9): the filled rate note when
 * amounts show in CAD, the unavailable note when CAD was asked for and no
 * rate is usable (AC-5), else nothing.
 */
function currencyLine(currency: EvaluationCurrency): string | null {
  if (currency.display === "cad" && currency.rate !== null) {
    return rateNote(currency.rate);
  }
  return currency.rateUnavailable ? CURRENCY_COPY.unavailable : null;
}

/**
 * The dock's starting amount when it is not the URL's own (S2.9d9): a USD
 * price shown in CAD starts at its CAD amount, so the field and its "CA$"
 * agree. Otherwise undefined: the dock reads the URL.
 */
function dockPrice(
  currency: EvaluationCurrency,
  askingPriceCents: number,
): string | undefined {
  if (currency.price === "usd" && currency.display === "cad" && currency.rate) {
    return centsToAmount(usdToCadCents(askingPriceCents, currency.rate.rateE4));
  }
  return undefined;
}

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
  const rateLine = currencyLine(currencyOf(evaluation));
  return (
    <div className="mm-data-footer">
      <p className="mm-data-source">{SOURCE_LABEL}</p>
      {rateLine !== null && <p className="mm-data-rate">{rateLine}</p>}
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
 * F3's shock annotation beside the confidence chip (S3.2d9): since S3.3 a
 * decorative glyph only (S3.3d3). It has no tooltip and no focus stop, and
 * is hidden from assistive technology, because ShockNote shows the sentence
 * as text, so it is announced once. The verdict never changes.
 */
function ShockMark() {
  return (
    <span className="mm-rec-shock" aria-hidden="true">
      {SHOCK_ICON}
    </span>
  );
}

/**
 * F3's shock sentence as a visible line directly under the reason (S3.3d1):
 * the filled locked SHOCK_NOTICE, byte for byte (S3.3d2; S3.4). Server-rendered,
 * so it shows without hover, focus or JavaScript (S3.3d5). The reason line
 * above it is untouched.
 */
function ShockNote({ annotation }: { annotation: ShockAnnotation }) {
  return <p className="mm-rec-shock-note">{shockTooltip(annotation)}</p>;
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

function OkView({
  evaluation,
  typedCard,
  retailers,
}: {
  evaluation: OkEvaluation;
  /** The query's card, the share link's path only if the resolved name fails the guard. */
  typedCard?: string;
  /** The parsed affiliate identifiers (S13.1d1). */
  retailers: RetailerConfig;
}) {
  const { printing, recommendation, requestedFinish, historyUnavailable } =
    evaluation;
  const { kind, confidence, reason, signals } = recommendation;
  const insufficient = kind === "insufficient_data";
  const currency = currencyOf(evaluation);
  const money = usdFormatter(currency.display, currency.rate);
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
                {signals.shockAnnotation !== null && <ShockMark />}
              </div>
            )}
            <p className="mm-rec-reason">{reasonText}</p>
            {/* S3.3d1: the shock sentence as text, under the reason. */}
            {signals.shockAnnotation !== null && (
              <ShockNote annotation={signals.shockAnnotation} />
            )}
            <DisagreeControl />
            {/* F7 (S7.1d4): after the Disagree line, before the disclaimer. */}
            <ResultActions>
              <ShareAction href={shareHref(evaluation, typedCard)} />
              {/* F6 (S6.1d8): beside Share, its entry from this render. */}
              <AddToListAction entry={listEntryOf(evaluation, typedCard)} />
            </ResultActions>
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
                {signalTiles(signals, money).map((tile) => (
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
            {/* S13.1d5: last in the panel, from the printing alone. */}
            <RetailerLinks
              cardName={printing.name}
              links={buildRetailerLinks(
                {
                  name: printing.name,
                  set: printing.set,
                  collectorNumber: printing.collector_number,
                  finish: requestedFinish,
                  tcgplayerId: printing.tcgplayer_id,
                  tcgplayerEtchedId: printing.tcgplayer_etched_id,
                },
                retailers,
              )}
            />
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
        shownPrice={dockPrice(currency, evaluation.askingPriceCents)}
      />
    </div>
  );
}

/**
 * The panel's query as F5's LogRequest (S5.1d9): no kind, price or
 * category. The asking price is the evaluation's USD cents, the engine's
 * input, so the server's recompute reads no rate and stores the same cents
 * for a CAD price (S2.9d12).
 */
export function logRequestOf(
  query: EvaluationQuery,
  evaluation: OkEvaluation,
): LogRequest {
  return {
    card: query.card,
    askingPriceCents: evaluation.askingPriceCents,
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
  retailers = NO_AFFILIATES,
}: {
  evaluation: Evaluation;
  query?: EvaluationQuery;
  /** S13.1: the affiliate identifiers; absent means no retailer links. */
  retailers?: RetailerConfig;
}) {
  switch (evaluation.status) {
    case "ok":
      return query === undefined ? (
        <OkView evaluation={evaluation} retailers={retailers} />
      ) : (
        <RecommendationLogger
          request={logRequestOf(query, evaluation)}
          action={logRecommendation}
        >
          <OkView
            evaluation={evaluation}
            typedCard={query.card}
            retailers={retailers}
          />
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
    case "currency_unavailable":
      return (
        <div
          className="mm-result mm-result-message"
          data-status="currency_unavailable"
          role="alert"
        >
          <p className="mm-result-message-text">{CURRENCY_COPY.unavailable}</p>
          <LogTriggerHandoff retryable={false} />
        </div>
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
