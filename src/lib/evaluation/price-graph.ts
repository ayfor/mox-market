// The price history graph's model (S2.8d1, S2.8d6, S2.8d7): the rows the
// recommendation already read, and the asking price, as screen fractions the
// result page draws. Pure: no React, no Next, no read. Money stays integer
// cents; only the fractions (geometry, not money) are floats.
import type { PriceSnapshot } from "@/lib/recommendation/types";

/** The reader's window: asOf − 30 to asOf inclusive, 31 calendar dates. */
export const PRICE_GRAPH_WINDOW_DAYS = 30;

/** Fewer usable rows than this and the graph shows its empty state (AC-4). */
export const PRICE_GRAPH_MIN_POINTS = 2;

const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** One stored row on the plot. */
export interface PriceGraphPoint {
  readonly date: string;
  /** Days after the window's start, 0 to PRICE_GRAPH_WINDOW_DAYS. */
  readonly dayIndex: number;
  readonly priceCents: number;
  /** 0 at the left edge, 1 at the right. */
  readonly x: number;
  /** 0 at the top, 1 at the bottom. */
  readonly y: number;
}

export type PriceGraphModel =
  | { readonly kind: "empty" }
  | {
      readonly kind: "graph";
      /** The window's first and last dates, asOf − 30 and asOf. */
      readonly startDate: string;
      readonly endDate: string;
      /** The oldest and newest plotted rows' dates. */
      readonly firstDate: string;
      readonly lastDate: string;
      /** The y domain in integer cents, the asking price always inside it. */
      readonly domainMinCents: number;
      readonly domainMaxCents: number;
      readonly askingPriceCents: number;
      readonly askingY: number;
      readonly lowCents: number;
      readonly highCents: number;
      readonly latestCents: number;
      readonly lowY: number;
      readonly highY: number;
      /** Runs of consecutive dates, each of two or more rows. */
      readonly segments: readonly (readonly PriceGraphPoint[])[];
      /** Rows with no neighbour on either side: drawn as dots, never joined. */
      readonly dots: readonly PriceGraphPoint[];
    };

export interface PriceGraphInput {
  readonly rows: readonly PriceSnapshot[];
  /** The reader's asOf, "YYYY-MM-DD". */
  readonly asOf: string;
  readonly askingPriceCents: number;
}

/** UTC midnight of a "YYYY-MM-DD" date in ms, or null when it is not one. */
function dayMs(date: string): number | null {
  if (!ISO_DATE.test(date)) return null;
  const ms = Date.parse(`${date}T00:00:00.000Z`);
  if (Number.isNaN(ms)) return null;
  // Date.parse rolls 2026-02-30 over; a real date round-trips.
  return new Date(ms).toISOString().slice(0, 10) === date ? ms : null;
}

function isoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** The y domain (S2.8d7): rows and asking price, padded a tenth, floored at 0. */
function domainOf(values: readonly number[]): [number, number] {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = Math.max(
    1,
    hi === lo ? Math.ceil(hi / 10) : Math.ceil((hi - lo) / 10),
  );
  return [Math.max(0, lo - pad), hi + pad];
}

/**
 * The graph for one evaluation's rows. Rows that are not objects, lie
 * outside the window, carry a malformed or repeated date, or a price that is
 * not a non-negative integer are dropped (the reader never returns them;
 * defence only, so a render never throws on a row).
 */
export function buildPriceGraph({
  rows,
  asOf,
  askingPriceCents,
}: PriceGraphInput): PriceGraphModel {
  const endMs = dayMs(asOf);
  if (endMs === null) return { kind: "empty" };
  const startMs = endMs - PRICE_GRAPH_WINDOW_DAYS * DAY_MS;

  const byDay = new Map<number, { date: string; priceCents: number }>();
  for (const row of rows as readonly unknown[]) {
    if (row === null || typeof row !== "object") continue;
    const { date, priceCents } = row as Partial<PriceSnapshot>;
    if (typeof date !== "string" || typeof priceCents !== "number") continue;
    const ms = dayMs(date);
    if (ms === null || ms < startMs || ms > endMs) continue;
    if (!Number.isSafeInteger(priceCents) || priceCents < 0) continue;
    const dayIndex = Math.round((ms - startMs) / DAY_MS);
    if (byDay.has(dayIndex)) continue;
    byDay.set(dayIndex, { date, priceCents });
  }
  if (byDay.size < PRICE_GRAPH_MIN_POINTS) return { kind: "empty" };

  const days = [...byDay.keys()].sort((a, b) => a - b);
  const prices = days.map((d) => byDay.get(d)!.priceCents);
  const [domainMinCents, domainMaxCents] = domainOf([
    ...prices,
    askingPriceCents,
  ]);
  const span = domainMaxCents - domainMinCents;
  const yOf = (cents: number) => (domainMaxCents - cents) / span;

  const points: PriceGraphPoint[] = days.map((dayIndex) => {
    const { date, priceCents } = byDay.get(dayIndex)!;
    return {
      date,
      dayIndex,
      priceCents,
      x: dayIndex / PRICE_GRAPH_WINDOW_DAYS,
      y: yOf(priceCents),
    };
  });

  // Consecutive calendar dates join; a missing date starts a new run (AC-3).
  const runs: PriceGraphPoint[][] = [];
  for (const point of points) {
    const run = runs.at(-1);
    const last = run?.at(-1);
    if (
      run !== undefined &&
      last !== undefined &&
      point.dayIndex === last.dayIndex + 1
    ) {
      run.push(point);
    } else {
      runs.push([point]);
    }
  }

  const lowCents = Math.min(...prices);
  const highCents = Math.max(...prices);
  return {
    kind: "graph",
    startDate: isoDate(startMs),
    endDate: asOf,
    firstDate: points[0].date,
    lastDate: points[points.length - 1].date,
    domainMinCents,
    domainMaxCents,
    askingPriceCents,
    askingY: yOf(askingPriceCents),
    lowCents,
    highCents,
    latestCents: points[points.length - 1].priceCents,
    lowY: yOf(lowCents),
    highY: yOf(highCents),
    segments: runs.filter((run) => run.length > 1),
    dots: runs.filter((run) => run.length === 1).map((run) => run[0]),
  };
}
