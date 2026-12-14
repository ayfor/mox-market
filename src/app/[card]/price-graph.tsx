// The price history graph (S2.8; S2.8d2): a server component that draws the
// evaluated printing's stored prices as an inline SVG, with a dashed,
// labelled line at the asking price over the data. No client JavaScript and
// no read of its own: it draws the rows buildEvaluation already holds
// (S2.8d1). Every string comes from a copy module; every colour comes from
// result.css by class (S2.8d10). Labels are HTML, so the stretched SVG never
// distorts text, and all of them are aria-hidden: the SVG's accessible name
// states the facts (AC-5). No label sits over the plot (critique
// A11Y-LAYOUT-1, S2.8d16): the low and high prices take a gutter to its
// left, and the asking price a legend in the heading row with a dashed
// swatch, so no label hides a stored row.
//
// S2.9: in CAD every amount converts in money(), still the one formatting
// boundary; the model and its geometry stay in USD cents (a linear scale
// moves no point). The asking legend shows a CAD-typed price as typed, never
// converted back (S2.9d3).
import { MONTH_LABELS, PRICE_GRAPH_COPY } from "@/lib/copy/price-graph";
import { FORM_LABELS } from "@/lib/copy/result-labels";
import { usdToCadCents } from "@/lib/currency/convert";
import { formatMoney } from "@/lib/currency/format";
import {
  usdCurrency,
  type Evaluation,
  type EvaluationCurrency,
} from "@/lib/evaluation/build-evaluation";
import {
  buildPriceGraph,
  type PriceGraphPoint,
} from "@/lib/evaluation/price-graph";
import { formatCents } from "@/lib/evaluation/tiles";
import { fillTemplate } from "@/lib/recommendation/copy";
import { UI_COPY } from "@/lib/recommendation/ui-copy";
import type { CSSProperties } from "react";

type OkEvaluation = Extract<Evaluation, { status: "ok" }>;

/** The SVG's user space; preserveAspectRatio="none" stretches it to the plot. */
const VIEW = 1000;

/** Low and high labels closer than this (a label's height) show only the high one. */
const PRICE_LABEL_MIN_GAP = 0.12;

/** The dash of the asking line: distinct from the solid series without colour. */
export const ASK_DASH = "6 4";

/** The legend swatch's length in px: two and a half dashes. */
const SWATCH = 24;

/** An amount to show: USD cents from the model, or a CAD amount as typed. */
type Amount = { readonly usdCents: number } | { readonly cadCents: number };

/**
 * The one money formatting boundary (S2.8d8): cents become text only here.
 * S2.9: USD cents convert to CAD cents once, half up, when the display is
 * CAD with a rate; a CAD amount as typed is formatted as is.
 */
function money(amount: Amount, currency: EvaluationCurrency): string {
  if ("cadCents" in amount) return formatMoney(amount.cadCents, "cad");
  if (currency.display === "cad" && currency.rate !== null) {
    return formatMoney(
      usdToCadCents(amount.usdCents, currency.rate.rateE4),
      "cad",
    );
  }
  return formatCents(amount.usdCents);
}

/** The asking line's amount: as typed when CAD, else the engine's USD cents. */
function askingAmount(
  currency: EvaluationCurrency,
  askingPriceCents: number,
): Amount {
  return currency.price === "cad"
    ? { cadCents: currency.askingAmountCents }
    : { usdCents: askingPriceCents };
}

/** "2026-09-10" as "Sep 10". */
function dateLabel(date: string): string {
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  return `${MONTH_LABELS[month - 1]} ${day}`;
}

/** A fraction of the SVG's user space, short enough for an attribute. */
const at = (fraction: number) => +(fraction * VIEW).toFixed(2);

/** One run of consecutive dates as a polyline path. */
function runPath(run: readonly PriceGraphPoint[]): string {
  return run
    .map((p, i) => `${i === 0 ? "M" : "L"} ${at(p.x)} ${at(p.y)}`)
    .join(" ");
}

/** A position for CSS, never a colour. */
const yStyle = (y: number) =>
  ({ "--mm-graph-y": y.toFixed(4) }) as CSSProperties;

/**
 * The price gutter's width, in ch of the labels' tabular figures: the
 * plot starts after it, so no price label sits over a stored row
 * (critique A11Y-LAYOUT-1). A size for CSS, never a colour.
 */
const gutterStyle = (...labels: string[]) =>
  ({
    "--mm-graph-gutter": `${Math.max(...labels.map((l) => l.length))}ch`,
  }) as CSSProperties;

export function PriceGraph({ evaluation }: { evaluation: OkEvaluation }) {
  const { priceHistory, askingPriceCents, historyUnavailable } = evaluation;
  const currency = evaluation.currency ?? usdCurrency(askingPriceCents);
  const model = historyUnavailable
    ? ({ kind: "empty" } as const)
    : buildPriceGraph({
        rows: priceHistory.rows,
        asOf: priceHistory.asOf,
        askingPriceCents,
      });

  return (
    <section className="mm-price-graph">
      <div className="mm-price-graph-head">
        <h2 className="mm-price-graph-heading">{PRICE_GRAPH_COPY.heading}</h2>
        {model.kind === "graph" && (
          <p className="mm-price-graph-legend" aria-hidden="true">
            <svg
              className="mm-price-graph-swatch"
              width={SWATCH}
              height={2}
              viewBox={`0 0 ${SWATCH} 2`}
              aria-hidden="true"
            >
              <line
                className="mm-price-graph-ask-swatch"
                x1={0}
                x2={SWATCH}
                y1={1}
                y2={1}
                strokeDasharray={ASK_DASH}
              />
            </svg>
            {FORM_LABELS.price}{" "}
            {money(askingAmount(currency, model.askingPriceCents), currency)}
          </p>
        )}
      </div>
      {model.kind === "empty" ? (
        <p className="mm-price-graph-empty">
          {historyUnavailable
            ? UI_COPY.historyUnavailable
            : PRICE_GRAPH_COPY.empty}
        </p>
      ) : (
        <GraphFigure model={model} currency={currency} />
      )}
    </section>
  );
}

function GraphFigure({
  model,
  currency,
}: {
  model: Extract<ReturnType<typeof buildPriceGraph>, { kind: "graph" }>;
  currency: EvaluationCurrency;
}) {
  const low = money({ usdCents: model.lowCents }, currency);
  const high = money({ usdCents: model.highCents }, currency);
  const latest = money({ usdCents: model.latestCents }, currency);
  const asking = money(
    askingAmount(currency, model.askingPriceCents),
    currency,
  );
  const name = fillTemplate(PRICE_GRAPH_COPY.summary, {
    start: dateLabel(model.firstDate),
    end: dateLabel(model.lastDate),
    low,
    high,
    latest,
    asking,
  });
  const showLow = model.lowY - model.highY >= PRICE_LABEL_MIN_GAP;

  return (
    <figure className="mm-price-graph-figure" style={gutterStyle(high, low)}>
      <div className="mm-price-graph-plot">
        <svg
          className="mm-price-graph-svg"
          role="img"
          aria-label={name}
          viewBox={`0 0 ${VIEW} ${VIEW}`}
          preserveAspectRatio="none"
          overflow="visible"
        >
          <line
            className="mm-price-graph-rule"
            x1={0}
            x2={VIEW}
            y1={at(model.highY)}
            y2={at(model.highY)}
          />
          {model.lowCents !== model.highCents && (
            <line
              className="mm-price-graph-rule"
              x1={0}
              x2={VIEW}
              y1={at(model.lowY)}
              y2={at(model.lowY)}
            />
          )}
          {model.segments.map((run) => (
            <path
              key={run[0].date}
              className="mm-price-graph-series"
              d={runPath(run)}
            />
          ))}
          {model.dots.map((point) => (
            <path
              key={point.date}
              className="mm-price-graph-dot"
              d={`M ${at(point.x)} ${at(point.y)} h 0`}
            />
          ))}
          {/* Last, so the asking line overlays the data (AC-2). */}
          <line
            className="mm-price-graph-ask"
            x1={0}
            x2={VIEW}
            y1={at(model.askingY)}
            y2={at(model.askingY)}
            strokeDasharray={ASK_DASH}
          />
        </svg>
        <span
          className="mm-price-graph-label"
          style={yStyle(model.highY)}
          aria-hidden="true"
        >
          {high}
        </span>
        {showLow && (
          <span
            className="mm-price-graph-label"
            style={yStyle(model.lowY)}
            aria-hidden="true"
          >
            {low}
          </span>
        )}
      </div>
      <div className="mm-price-graph-axis" aria-hidden="true">
        <span className="mm-price-graph-date">
          {dateLabel(model.startDate)}
        </span>
        <span className="mm-price-graph-date">{dateLabel(model.endDate)}</span>
      </div>
    </figure>
  );
}
