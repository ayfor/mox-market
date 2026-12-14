"use client";

// The /list summary panel (S6.2d9; F6 §UI, §Aggregate; AC-1 to AC-3, AC-5,
// AC-7). Facts only (C4 ruling 2 = A): a section labelled by its heading,
// one paragraph per ruled line, plain text. No badge class, no colour per
// kind, no live region (S6.2d12): a screen reader hears only the status
// line's "Removed {card}." and can read the panel, which sits before the
// rows. The lines come from summary-text.ts, the one place they are filled.
import { useCurrency, type RateSource } from "@/components/currency-provider";
import type { Currency, UsableRate } from "@/lib/currency/consts";
import type { ListSummary as Summary } from "@/lib/list/aggregate";
import { summaryLines } from "@/lib/list/summary-text";
import { Suspense, use, useId } from "react";

const isThenable = (rate: RateSource): rate is Promise<UsableRate | null> =>
  rate !== null && typeof (rate as { then?: unknown }).then === "function";

function Panel({
  summary,
  display,
  rate,
}: {
  summary: Summary;
  display: Currency;
  rate: UsableRate | null;
}) {
  const id = useId();
  const lines = summaryLines(summary, display, rate);
  return (
    <section className="mm-list-summary" aria-labelledby={`${id}-heading`}>
      <h2 className="mm-list-summary-heading" id={`${id}-heading`}>
        {lines.heading}
      </h2>
      <p className="mm-list-summary-line">{lines.counts}</p>
      <p className="mm-list-summary-line">{lines.totals}</p>
      {lines.waitPremium !== null && (
        <p className="mm-list-summary-line">{lines.waitPremium}</p>
      )}
      {lines.coverage !== null && (
        <p className="mm-list-summary-line">{lines.coverage}</p>
      )}
    </section>
  );
}

/** The CAD panel once the streamed rate has settled. */
function StreamedRatePanel({
  summary,
  rate,
}: {
  summary: Summary;
  rate: Promise<UsableRate | null>;
}) {
  return <Panel summary={summary} display="cad" rate={use(rate)} />;
}

/**
 * The panel in the page's display currency. A USD display never reads the
 * rate. A CAD display with the rate still streaming shows the USD lines
 * until it settles, as the rows' prices do (S6.1d16).
 */
export function ListSummary({ summary }: { summary: Summary }) {
  const { currency, rate } = useCurrency();
  if (currency === "cad" && isThenable(rate)) {
    return (
      <Suspense
        fallback={<Panel summary={summary} display="usd" rate={null} />}
      >
        <StreamedRatePanel summary={summary} rate={rate} />
      </Suspense>
    );
  }
  return (
    <Panel
      summary={summary}
      display={currency}
      rate={isThenable(rate) ? null : rate}
    />
  );
}
