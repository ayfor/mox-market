// The pending state (F2 §UI loading state, AC-8; S2.1d10): a badge
// placeholder, four tile placeholders and the two selector slots, laid out
// like the result so the swap causes no layout shift. Each slot fills its
// track of the fixed-height .mm-selector-row, as PrintingSelect and
// FinishSelect do (S2.3d7, AC-12). With `staleBanner` it keeps the stale
// banner the last panel showed, the same element and text, so its height
// matches at every width (S2.3 ADV-1); the copy is aria-hidden, since the
// panel already announced it. No hooks: ResultSlot and SlotSkeleton (client)
// decide `staleBanner`.
//
// S2.5 (AC-13, S2.5d12): two slots only the mobile layout shows. The chip
// line under the printing line takes the last settled panel's chip-row
// height (one 28 px line by default; none when that panel had no chips), and
// the dock slot takes the price dock's place. With `dock` the skeleton
// carries data-dock, which shows the dock slot and keeps the entry form
// hidden below 768 px, as the ok panel it stands in for does (S2.5d10).
//
// S2.7 (AC-3, S2.7d6): each selector slot holds the LoadingIndicator,
// centred, where the Printing and Finish controls were. The skeleton's
// status and aria-busy announce the pending state; the indicators are
// aria-hidden. With `indicatorElapsedMs` they resume a wait the pending
// skeleton already showed (critique S27-RACE-1).
//
// S2.11 (AC-4, S2.11d5): the heading sits above the grid from 768 px, so the
// art's top follows the heading's height. The chip line shows at every width,
// and with `headingHeight` the root carries the last settled panel's heading
// height as --mm-skeleton-heading-height, the skeleton heading's min-height,
// so a two-line name or a chipless card keeps the art still across a switch.
// 0 sets nothing. With `afterMessage` (the last settled panel was an error,
// invalid or miss panel, with no heading to remember) and no chip line, the
// skeleton still shows the first load's one-line chip guess from 768 px, as
// a wide-only line MOBILE hides, so a Retry that lands on a card with chips
// keeps the art still and phones stay as S2.5d12 left them (critique
// S211-LS-1).
//
// S2.8 (AC-8, S2.8d5): the graph placeholder, last in the column, at the
// graph panel's fixed 240 px, so the page below does not move when it lands.
import { LoadingIndicator } from "@/components/loading-indicator";
import { LOADING_LABEL } from "@/lib/copy/result-labels";
import { UI_COPY } from "@/lib/recommendation/ui-copy";
import type { CSSProperties } from "react";

const TILE_SLOTS = ["delta", "trend", "range", "volatility"] as const;

/** One chip line's height, reserved when no panel has settled yet. */
export const DEFAULT_CHIP_ROW_HEIGHT = 28;

export function PanelSkeleton({
  staleBanner = false,
  dock = false,
  chipRowHeight = DEFAULT_CHIP_ROW_HEIGHT,
  indicatorElapsedMs = 0,
  headingHeight = 0,
  afterMessage = false,
}: {
  /** Reserve the stale banner above the grid, as the ok panel shows it. */
  readonly staleBanner?: boolean;
  /** The panel it stands in for is likely ok: reserve the mobile dock (S2.5d10). */
  readonly dock?: boolean;
  /** The mobile chip line's height in px; 0 reserves none (S2.5d12). */
  readonly chipRowHeight?: number;
  /** How long the wait the selector slots show has run, in ms (S27-RACE-1). */
  readonly indicatorElapsedMs?: number;
  /** The last settled panel's .mm-card-heading height in px; 0 for none (S2.11d5). */
  readonly headingHeight?: number;
  /** The last settled panel was a message panel: reserve a wide-only chip line (critique S211-LS-1). */
  readonly afterMessage?: boolean;
}) {
  const style =
    headingHeight > 0
      ? ({
          "--mm-skeleton-heading-height": `${headingHeight}px`,
        } as CSSProperties)
      : undefined;
  return (
    <div
      className="mm-result mm-skeleton"
      role="status"
      aria-busy="true"
      aria-label={LOADING_LABEL}
      data-dock={dock || undefined}
      style={style}
    >
      {staleBanner && (
        <p
          className="mm-stale-banner"
          aria-hidden="true"
          data-skeleton-part="banner"
        >
          {UI_COPY.staleBanner}
        </p>
      )}
      <div className="mm-result-grid">
        <div
          className="mm-card-art mm-skeleton-block"
          data-skeleton-part="image"
        />
        <div className="mm-card-heading">
          <span
            className="mm-skeleton-block mm-skeleton-title"
            data-skeleton-part="title"
          />
          <span
            className="mm-skeleton-block mm-skeleton-line"
            data-skeleton-part="set"
          />
          {chipRowHeight > 0 ? (
            <span
              className="mm-skeleton-chips"
              data-skeleton-part="chips"
              style={{ height: chipRowHeight }}
            />
          ) : (
            afterMessage && (
              <span
                className="mm-skeleton-chips mm-skeleton-chips--wide-only"
                data-skeleton-part="chips"
                style={{ height: DEFAULT_CHIP_ROW_HEIGHT }}
              />
            )
          )}
        </div>
        <div className="mm-result-main">
          <div className="mm-selector-row">
            <span
              className="mm-skeleton-block mm-skeleton-selector"
              data-skeleton-part="selector"
            >
              <LoadingIndicator elapsedMs={indicatorElapsedMs} />
            </span>
            <span
              className="mm-skeleton-block mm-skeleton-selector"
              data-skeleton-part="selector"
            >
              <LoadingIndicator elapsedMs={indicatorElapsedMs} />
            </span>
          </div>
          <div className="mm-rec-panel">
            <div className="mm-rec-head">
              <span
                className="mm-skeleton-block mm-skeleton-badge"
                data-skeleton-part="badge"
              />
            </div>
            <span
              className="mm-skeleton-block mm-skeleton-line"
              data-skeleton-part="reason"
            />
            <span
              className="mm-skeleton-block mm-skeleton-line mm-skeleton-line--short"
              data-skeleton-part="disclaimer"
            />
            <div className="mm-rec-tiles">
              {TILE_SLOTS.map((slot) => (
                <div
                  key={slot}
                  className="mm-rec-tile mm-skeleton-tile"
                  data-skeleton-part="tile"
                />
              ))}
            </div>
          </div>
          <div
            className="mm-price-graph mm-skeleton-block"
            data-skeleton-part="graph"
          />
        </div>
      </div>
      <div className="mm-skeleton-dock" data-skeleton-part="dock" />
    </div>
  );
}
